"use client";

import { useEffect } from "react";
import { useI18n } from "@/components/language";
import { MessagePage } from "@/components/message-page";
import { ButtonDot } from "@/components/ui";
import { pair } from "@/lib/i18n/lang";

/** Something in a page broke. A full reload on purpose: it starts from a clean state. */
export default function ErrorPage({ error }: { error: Error & { digest?: string } }) {
  const { t } = useI18n();
  useEffect(() => console.error(error), [error]);
  return (
    <MessagePage title={pair("Something went wrong", "Algo correu mal")} text={pair("The page couldn't be shown. Your data is not affected.", "Não foi possível mostrar a página. Os teus dados não foram afetados.")}>
      <button className="btn btn-lg" onClick={() => window.location.reload()}>
        {t("Try again", "Tentar de novo")}
        <ButtonDot />
      </button>
    </MessagePage>
  );
}
