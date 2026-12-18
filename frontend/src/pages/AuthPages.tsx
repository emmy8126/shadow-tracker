import { SignIn, SignUp } from "@clerk/react";
import { Scissors } from "lucide-react";

const STAGES = ["Fabric", "Cutting", "Fabrication", "Cast", "Pressing", "Shop"];

function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen grid lg:grid-cols-[1.1fr_1fr] bg-background">
      <aside className="hidden lg:flex flex-col justify-between bg-[#0F172A] text-slate-100 p-12 relative overflow-hidden">
        <div className="absolute inset-0 opacity-[0.07] [background-image:repeating-linear-gradient(90deg,#fff_0_1px,transparent_1px_32px),repeating-linear-gradient(0deg,#fff_0_1px,transparent_1px_32px)]" />
        <div className="relative flex items-center gap-3">
          <div className="size-10 rounded-md bg-blue-600 grid place-items-center">
            <Scissors className="size-5" />
          </div>
          <span className="font-heading font-extrabold tracking-[0.2em] text-sm">SHADOW TRACKER</span>
        </div>
        <div className="relative space-y-8">
          <h1 className="text-4xl xl:text-5xl font-extrabold leading-tight max-w-md">
            Know where every piece sits — from roll to rack.
          </h1>
          <ol className="flex flex-wrap items-center gap-2 font-mono text-xs">
            {STAGES.map((s, i) => (
              <li key={s} className="flex items-center gap-2">
                <span className="rounded border border-slate-600 px-2 py-1 text-slate-300">{s}</span>
                {i < STAGES.length - 1 && <span className="text-slate-500">→</span>}
              </li>
            ))}
          </ol>
        </div>
        <p className="relative text-xs text-slate-400 font-mono">Private workspace · owner access only</p>
      </aside>
      <main className="flex items-center justify-center p-6">{children}</main>
    </div>
  );
}

export function SignInPage() {
  return (
    <AuthLayout>
      <div data-testid="sign-in-page">
        <SignIn routing="path" path="/sign-in" signUpUrl="/sign-up" withSignUp />
      </div>
    </AuthLayout>
  );
}

export function SignUpPage() {
  return (
    <AuthLayout>
      <div data-testid="sign-up-page">
        <SignUp routing="path" path="/sign-up" signInUrl="/sign-in" />
      </div>
    </AuthLayout>
  );
}
