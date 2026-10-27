"use client";

// Ancienne adresse de la vérification d'email : tout passe désormais par /verify-otp.
import { useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";

function Redirection() {
  const router = useRouter();
  const email = useSearchParams().get("email");

  useEffect(() => {
    router.replace(email ? `/verify-otp?email=${encodeURIComponent(email)}` : "/");
  }, [email, router]);

  return <div className="min-h-screen bg-app-bg" />;
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-app-bg" />}>
      <Redirection />
    </Suspense>
  );
}
