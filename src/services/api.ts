import axios, { type AxiosInstance, type AxiosResponse } from 'axios';
import Cookies from 'js-cookie';
import type { CredentialResponse } from '@react-oauth/google';
import { type AuthResponse, type ChatBot, type ChatDetails, type ChatSession, type ReligiousBot, type UpdateChatBotRequest, type User } from '../types/interfaces';

// VITE_API_BASE_URL points local development at a local backend.
export const BASE_URL = import.meta.env.VITE_API_BASE_URL || 'https://backend-api.techkarmic.com';

const SESSION_COOKIE = 'session_token';
const REFRESH_COOKIE = 'refresh_token';
// How long the server accepts a refresh token (backend session.service.ts).
const COOKIE_DAYS = 24;
const REQUEST_TIMEOUT_MS = 10_000;
// Name of the browser lock that lets only one tab refresh at a time.
const REFRESH_LOCK = 'creatorsai-refresh';

export const getAccessToken = () => Cookies.get(SESSION_COOKIE);
export const getRefreshToken = () => Cookies.get(REFRESH_COOKIE);

const setCookie = (name: string, value: string) =>
    Cookies.set(name, value, { expires: COOKIE_DAYS, sameSite: 'lax', secure: window.location.protocol === 'https:' });

export const setSession = (sessionToken: string, refreshToken: string) => {
    setCookie(SESSION_COOKIE, sessionToken);
    setCookie(REFRESH_COOKIE, refreshToken);
};

export const clearSession = () => {
    Cookies.remove(SESSION_COOKIE);
    Cookies.remove(REFRESH_COOKIE);
};

/** The server no longer accepts this sign-in. Any other failure leaves the user signed in. */
export class SessionExpiredError extends Error {}

const getAuthenticatedAxiosInstance = (): AxiosInstance => {
    const accessToken = getAccessToken();
    return axios.create({
        baseURL: BASE_URL,
        timeout: REQUEST_TIMEOUT_MS,
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
        },
    });
};

let refreshing: Promise<void> | null = null;

// A refresh token works once, so requests that fail together share one refresh.
function refreshAccessToken() {
    refreshing ??= refreshAcrossTabs().finally(() => { refreshing = null; });
    return refreshing;
}

async function refreshAcrossTabs() {
    const expired = getAccessToken();
    const refresh = async () => {
        // Another tab may have refreshed while this one waited for the lock.
        if (getAccessToken() === expired) await requestNewTokens();
    };
    if (navigator.locks) await navigator.locks.request(REFRESH_LOCK, refresh);
    else await refresh();
}

async function requestNewTokens() {
    const refreshToken = getRefreshToken();
    if (!refreshToken) throw new SessionExpiredError();
    try {
        const response = await axios.post(`${BASE_URL}/auth/refresh_token`, { refresh_token: refreshToken }, { timeout: REQUEST_TIMEOUT_MS });
        setSession(response.data.data.sessionToken, response.data.data.refreshToken);
    } catch (error) {
        if (axios.isAxiosError(error) && error.response?.status === 401) throw new SessionExpiredError();
        throw error;
    }
}

/** Gets new tokens. If the sign-in is over, forgets it and (unless told not to) reloads the page. */
export async function refreshOrSignOut(reload = true) {
    try {
        await refreshAccessToken();
    } catch (error) {
        if (error instanceof SessionExpiredError) {
            clearSession();
            if (reload) window.location.reload();
        }
        throw error;
    }
}

async function handleRequest<T>(
    requestFunc: () => Promise<AxiosResponse<T>>,
    options?: { suppressReloadOnAuthFail?: boolean }
): Promise<T> {
    try {
        const response = await requestFunc();
        return response.data;
    } catch (error) {
        if (!axios.isAxiosError(error) || error.response?.status !== 401) throw error;
        await refreshOrSignOut(!options?.suppressReloadOnAuthFail);
        const response = await requestFunc();
        return response.data;
    }
}

export const getUserDetails = async (suppressReloadOnAuthFail: boolean = false) => {
    const response = await handleRequest<{ data: User }>(
        () => getAuthenticatedAxiosInstance().get('/auth/me'),
        { suppressReloadOnAuthFail }
    );
    return response.data;
};

export const logout = async () => {
    try {
        // Through handleRequest so that an expired token is refreshed first: otherwise the server
        // would refuse, and the sign-in would stay valid there.
        await handleRequest(() => getAuthenticatedAxiosInstance().post('/auth/logout'), { suppressReloadOnAuthFail: true });
    } finally {
        clearSession();
    }
};

export const deleteAccount = async () => {
    await handleRequest(() => getAuthenticatedAxiosInstance().delete('/user/account'));
    clearSession();
};

// Not through handleRequest: there is no sign-in to refresh yet.
export const loginWithGoogle = async (data: CredentialResponse & { language: string }) => {
    const response = await axios.post<{ data: AuthResponse }>(`${BASE_URL}/auth/google_login`, data);
    return response.data;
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

export const editChatBot = async (body: UpdateChatBotRequest) => {
    const response = await handleRequest<{ data: ChatBot; }>(
        () => getAuthenticatedAxiosInstance().put(`/admin/chatbot/${body._id}`, body)
    );
    return response.data;
};

export const listAllChatBots = async () => {
    const response = await handleRequest<{ records: ChatBot[]; total: number; }>(() => getAuthenticatedAxiosInstance().get('/admin/chatbot')
    );
    return response;
};
