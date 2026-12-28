"use client";

import Link from "next/link";
import { pair } from "@/lib/i18n/lang";
import { useI18n } from "./language";
import { MessagePage } from "./message-page";
import { ButtonDot } from "./ui";

export function NotFound() {
  const { t } = useI18n();
  return (
    <MessagePage title={pair("Page not found", "Página não encontrada")} text={pair("This address doesn't exist in the dashboard.", "Este endereço não existe no painel.")}>
      <Link href="/home" className="btn btn-lg">
        {t("Go to Home", "Ir para a Home")}
        <ButtonDot />
      </Link>
    </MessagePage>
  );
}
