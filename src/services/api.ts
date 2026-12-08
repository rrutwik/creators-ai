import axios, { type AxiosInstance, type AxiosResponse } from 'axios';
import Cookies from 'js-cookie';
import { type AuthResponse, type ChatBot, type ChatDetails, type ChatSession, type ReligiousBot, type UpdateChatBotRequest, type User } from '../types/interfaces';

// VITE_API_BASE_URL points local development at a local backend.
export const BASE_URL = import.meta.env.VITE_API_BASE_URL || 'https://backend-api.techkarmic.com';

export const getAccessToken = () => Cookies.get('session_token');
export const getRefreshToken = () => Cookies.get('refresh_token');
export const isAuthenticated = () => !!getAccessToken();
export const setAccessToken = (token: string) =>
    Cookies.set('session_token', token, { expires: 1 });
export const setRefreshToken = (token: string) =>
    Cookies.set('refresh_token', token, { expires: 1 });

const getAuthenticatedAxiosInstance = (): AxiosInstance => {
    const accessToken = getAccessToken();
    return axios.create({
        baseURL: BASE_URL,
        timeout: 10000,
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
        },
    });
};

let refreshing: Promise<void> | null = null;

// A refresh token works once, so requests that fail together share one refresh.
export function refreshAccessToken() {
    refreshing ??= requestNewTokens().finally(() => { refreshing = null; });
    return refreshing;
}

async function requestNewTokens() {
    const refreshToken = getRefreshToken();
    if (!refreshToken) throw new Error('No refresh token available');
    try {
        const response = await axios.post(`${BASE_URL}/auth/refresh_token`, { refresh_token: refreshToken });
        setAccessToken(response.data.data.sessionToken);
        setRefreshToken(response.data.data.refreshToken);
    } catch (error) {
        throw new Error('Session refresh failed');
    }
}

export const getUserDetails = async (suppressReloadOnAuthFail: boolean = false) => {
    try {
        const response = await handleRequest<{ data: User }>(
            () => getAuthenticatedAxiosInstance().get('/auth/me'),
            { suppressReloadOnAuthFail }
        );
        return response.data;
    } catch (error) {
        console.error('Failed to fetch user details:', error);
        throw error;
    }
};

// Function to handle user logout
export const logout = async () => {
    try {
        const axiosInstance = getAuthenticatedAxiosInstance();
        await axiosInstance.post(`${BASE_URL}/auth/logout`);
        Cookies.remove('session_token');
        Cookies.remove('refresh_token');
    } catch (error) {
        console.error('Logout failed:', error);
        throw error;
    }
};

async function handleRequest<T>(
    requestFunc: () => Promise<AxiosResponse<T>>,
    options?: { suppressReloadOnAuthFail?: boolean }
): Promise<T> {
    try {
        const response = await requestFunc();
        return response.data;
    } catch (error) {
        if (axios.isAxiosError(error) && error.response?.status === 401) {
            try {
                await refreshAccessToken();
                const response = await requestFunc();
                return response.data;
            } catch (refreshError) {
                console.error('Error refreshing access token:', refreshError);
                if (!options?.suppressReloadOnAuthFail) {
                    logout();
                    window.location.reload();
                }
                throw refreshError;
            }
        } else {
            throw error;
        }
    }
}

export const loginWithGoogle = (data: AuthResponse) => {
    return handleRequest<{ data: AuthResponse }>(() => axios.post(`${BASE_URL}/auth/google_login`, data));
};

export const getPastChats = async (offset: number, limit: number) => {
    const data = await handleRequest<{ data: { records: ChatDetails[], total: number } }>(() =>
        getAuthenticatedAxiosInstance().get('/chat', { params: { offset, limit } })
    );
    return {
        data: data.data.records,
        total: data.data.total
    };
};

export const getChatSession = (chatId: string) => {
    return handleRequest<{ data: ChatSession }>(() => getAuthenticatedAxiosInstance().get(`/chat/${chatId}`));
};

export const renameChat = (chatUUID: string, name: string) => {
    return handleRequest<{ data: { name: string; uuid: string } }>(() =>
        getAuthenticatedAxiosInstance().patch(`/chat/${chatUUID}`, { name })
    );
};

export const deleteChat = (chatUUID: string) => {
    return handleRequest<{ message: string }>(() =>
        getAuthenticatedAxiosInstance().delete(`/chat/${chatUUID}`)
    );
};

export const getAvailableBots = async () => {
    return handleRequest<{ records: ReligiousBot[], total: number }>(() =>
        getAuthenticatedAxiosInstance().get('/chatbots')
    );
}

export const updateProfile = async (body: Partial<User>) => {
    const response = await handleRequest<{ data: User; }>(
        () => getAuthenticatedAxiosInstance().put('/user/profile', body)
    );
    return response.data;
};

// export const createCounselor = (body: CreateCounselorRequest) => {
//   return handleRequest<{ data: Counselor }>(
//     () => getAuthenticatedAxiosInstance().post('/chatbots', body)
//   ).then(response => response.data);
// };

export const editChatBot = async (body: UpdateChatBotRequest) => {
    const response = await handleRequest<{ data: ChatBot; }>(
        () => getAuthenticatedAxiosInstance().put(`/admin/chatbot/${body._id}`, body)
    );
    return response.data;
};

// export const deleteChatBot = (id: string) => {
//   return handleRequest<{ data: ChatBot }>(
//     () => getAuthenticatedAxiosInstance().delete(`/chatbots/${id}`)
//   ).then(response => response.data);
// };


export const listAllChatBots = async () => {
    const response = await handleRequest<{ records: ChatBot[]; total: number; }>(() => getAuthenticatedAxiosInstance().get('/admin/chatbot')
    );
    return response;
};