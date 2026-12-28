/**
 * Cookie that tells the menu what to show: "1" for the administrator, "view" for the administrator who is seeing the
 * dashboard as somebody else (VIEW), "demo" in the demonstration (lib/demo-mode.ts), "0" for everybody else. It opens nothing: the server never reads it to decide.
 */
export const ADMIN_HINT = "byd_admin";

/**
 * Cookie of "see as someone who isn't the administrator", set in Settings. The server answers the administrator as
 * it answers anybody else while it is "1" (asSeen in session.ts). It can only take access away, never give it.
 */
export const VIEW = "byd_view";
