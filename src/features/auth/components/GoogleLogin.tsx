import { GoogleLogin, type CredentialResponse } from "@react-oauth/google";
import { CardContent } from "../../../components/ui/card";
import * as Sentry from "../../../lib/sentry";

// Google draws the button at this exact width; 320 stuck out of the card on small phones.
const BUTTON_WIDTH_PX = "280";

export function GoogleLoginComponent({
  handleLoginSuccess,
  handleLoginError,
}: {
  handleLoginSuccess: (response: CredentialResponse) => void;
  handleLoginError: (error: unknown) => void;
}) {
  return (
    <CardContent className="w-full h-full flex justify-center items-center">
      <GoogleLogin
        onSuccess={(response) => {
          try {
            // `response` holds the Google credential: never log it or send it to Sentry.
            handleLoginSuccess(response);
          } catch (err) {
            console.error("Login error:", err);
            Sentry.captureException(err);
            handleLoginError(err);
          }
        }}
        onError={() => {
          Sentry.captureMessage("Login failed", "error");
          handleLoginError("Login failed, please try again.");
        }}
        containerProps={{
          style: {
            width: "100%",
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
          },
        }}
        text="signin_with"
        theme="filled_blue"
        shape="pill"
        size="large"
        width={BUTTON_WIDTH_PX}
      />
    </CardContent>
  );
}
