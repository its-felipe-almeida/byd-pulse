"use client";

import Link from "next/link";
import { pair } from "@/lib/i18n/lang";
import { useI18n } from "./language";
import { MESSAGE_BUTTON, MessagePage } from "./message-page";

export function NotFound() {
  const { t } = useI18n();
  return (
    <MessagePage title={pair("Page not found", "Página não encontrada")} text={pair("This address doesn't exist in the dashboard.", "Este endereço não existe no painel.")}>
      <Link href="/home" className={MESSAGE_BUTTON}>
        {t("Go to Home", "Ir para a Home")}
      </Link>
    </MessagePage>
  );
}
