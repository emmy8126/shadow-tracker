import { useLayoutEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { Show, useAuth } from "@clerk/react";
import { beginSession, configureAuthSession } from "@/lib/session";

function AuthBridge({ children }: { children: React.ReactNode }) {
  const { isLoaded, sessionId, getToken, signOut } = useAuth();
  const [readySession, setReadySession] = useState<typeof sessionId>();
  useLayoutEffect(() => {
    if (!isLoaded) return;
    configureAuthSession({ getToken, signOut: (redirectUrl) => signOut({ redirectUrl }) });
    if (readySession === sessionId) return;
    if (readySession !== undefined) beginSession();
    setReadySession(sessionId);
  }, [isLoaded, sessionId, readySession, getToken, signOut]);
  return isLoaded && sessionId !== undefined && readySession === sessionId ? children : null;
}

export default function RequireSignIn({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Show when="signed-in">
        <AuthBridge>{children}</AuthBridge>
      </Show>
      <Show when="signed-out">
        <Navigate to="/sign-in" replace />
      </Show>
    </>
  );
}
