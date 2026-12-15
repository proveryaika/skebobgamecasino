import { createClient } from "npm:@supabase/supabase-js@2";

const URL = Deno.env.get("SUPABASE_URL")!;
const publishable = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") || "{}").default;
const anon = Deno.env.get("SUPABASE_ANON_KEY") || publishable;
const secret = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}").default || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
if (!URL || !anon || !secret) throw new Error("Supabase function secrets are incomplete");

const authClient = createClient(URL, anon, { auth: { persistSession: false, autoRefreshToken: false } });
const admin = createClient(URL, secret, { auth: { persistSession: false, autoRefreshToken: false } });
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

function reply(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: cors });
}
function fail(message: string, status = 400) { return reply({ error: message }, status); }
function pseudoEmail(username: string) { return username + "@players.skebob.invalid"; }

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return fail("Method not allowed", 405);
  try {
    const body = await req.json();
    const mode = String(body.mode || "");
    if (mode === "login" || mode === "signup") {
      const username = String(body.username || "").trim().toLowerCase();
      const password = String(body.password || "");
      if (!/^[a-z0-9_]{3,20}$/.test(username)) return fail("Username: 3–20 латинских букв, цифр или _.");
      if (password.length < 8 || password.length > 72) return fail("Пароль должен быть от 8 до 72 символов.");

      const { data: existing, error: lookupError } = await admin
        .from("player_profiles").select("user_id").eq("username_normalized", username).maybeSingle();
      if (lookupError) throw lookupError;

      if (mode === "signup" && existing) return fail("Этот username уже занят.");
      // Create new accounts from either the login or registration tab.
      if (!existing) {
        const { error: createError } = await admin.auth.admin.createUser({
          email: pseudoEmail(username),
          password,
          email_confirm: true,
          user_metadata: { username },
        });
        if (createError) {
          if (!/already|exists|registered/i.test(createError.message)) throw createError;
        }
      }

      const { data, error } = await authClient.auth.signInWithPassword({
        email: pseudoEmail(username), password,
      });
      if (error || !data.session || !data.user) return fail(
        existing ? "Неверный username или пароль." : (error?.message || "Не удалось создать аккаунт.")
      );
      return reply({ session: data.session, user: data.user });
    }

    if (mode === "refresh") {
      const refresh_token = String(body.refresh_token || "");
      if (!refresh_token) return fail("Refresh token required.");
      const { data, error } = await authClient.auth.refreshSession({ refresh_token });
      if (error || !data.session || !data.user) return fail("Сессия истекла. Войди снова.", 401);
      return reply({ session: data.session, user: data.user });
    }

    const bearer = req.headers.get("Authorization") || "";
    const token = bearer.replace(/^Bearer\s+/i, "");
    if (!token) return fail("Требуется вход.", 401);
    const { data: userData, error: userError } = await authClient.auth.getUser(token);
    const user = userData.user;
    if (userError || !user) return fail("Сессия недействительна.", 401);

    if (mode === "load") {
      const [{ data: profile, error: profileError }, { data: wallet, error: walletError }, { data: save, error: saveError }] = await Promise.all([
        admin.from("player_profiles").select("username").eq("user_id", user.id).single(),
        admin.from("player_wallets").select("balance").eq("user_id", user.id).single(),
        admin.from("player_saves").select("game_state").eq("user_id", user.id).maybeSingle(),
      ]);
      if (profileError) throw profileError;
      if (walletError) throw walletError;
      if (saveError) throw saveError;
      return reply({ username: profile.username, balance: Number(wallet.balance), save: save?.game_state || {} });
    }

    if (mode === "save") {
      const incoming = body.save && typeof body.save === "object" && !Array.isArray(body.save) ? { ...body.save } : {};
      for (const key of ["balance", "balance_stars", "wallet", "stars", "money"]) delete incoming[key];
      const { error } = await admin.from("player_saves").upsert(
        { user_id: user.id, game_state: incoming, updated_at: new Date().toISOString() },
        { onConflict: "user_id" }
      );
      if (error) throw error;
      return reply({ ok: true });
    }

    if (mode === "leaderboard") return reply({ players: [] });
    return fail("Неизвестный режим запроса.");
  } catch (error) {
    console.error("skebob-auth error:", error);
    return fail("Ошибка сервера авторизации.", 500);
  }
});
