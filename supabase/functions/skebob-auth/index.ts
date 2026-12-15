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

    if (mode === "badge_admin_check" || mode === "admin_status") {
      const { data: actor, error: actorError } = await admin.from("player_profiles")
        .select("username").eq("user_id", user.id).maybeSingle();
      if (actorError) throw actorError;
      const isOfficial = String(actor?.username || "").trim().toLowerCase() === "official";
      return reply({ ok: true, is_official: isOfficial, is_admin: isOfficial });
    }

    if (mode === "presence_ping") {
      const now = new Date().toISOString();
      const { error } = await admin.from("player_presence")
        .upsert({ user_id: user.id, last_seen_at: now }, { onConflict: "user_id" });
      if (error) throw error;
      return reply({ ok: true, last_seen_at: now });
    }

    if (mode === "admin_lookup" || mode === "admin_players") {
      const { data: actor, error: actorError } = await admin.from("player_profiles")
        .select("username").eq("user_id", user.id).maybeSingle();
      if (actorError) throw actorError;
      if (String(actor?.username || "").trim().toLowerCase() !== "official") return fail("Нет доступа к панели администратора.", 403);

      const now = Date.now();
      if (mode === "admin_lookup") {
        const nickname = String(body.nickname || "").trim().toLowerCase();
        if (!/^[a-z0-9_]{3,20}$/.test(nickname)) return fail("Введи корректный ник (3–20 символов).");
        const { data: target, error: targetError } = await admin.from("player_profiles")
          .select("user_id,username,created_at").eq("username_normalized", nickname).maybeSingle();
        if (targetError) throw targetError;
        if (!target) return fail("Аккаунт с таким ником не найден.", 404);
        const [{ data: wallet, error: walletError }, { data: presence, error: presenceError }, { data: badge, error: badgeError }] = await Promise.all([
          admin.from("player_wallets").select("balance").eq("user_id", target.user_id).maybeSingle(),
          admin.from("player_presence").select("last_seen_at").eq("user_id", target.user_id).maybeSingle(),
          admin.from("player_profile_badges").select("color").eq("user_id", target.user_id).maybeSingle(),
        ]);
        if (walletError) throw walletError;
        if (presenceError) throw presenceError;
        if (badgeError) throw badgeError;
        const lastSeen = presence?.last_seen_at || null;
        const isOnline = !!lastSeen && now - new Date(lastSeen).getTime() <= 90000;
        return reply({ nickname: target.username, player_nickname: target.username,
          balance: Number(wallet?.balance || 0), player_balance: Number(wallet?.balance || 0),
          is_online: isOnline, last_seen_at: lastSeen, created_at: target.created_at,
          badge_color: badge?.color || null });
      }

      const { data: profiles, error: profilesError } = await admin.from("player_profiles")
        .select("user_id,username,created_at").order("created_at", { ascending: true });
      if (profilesError) throw profilesError;
      const ids = (profiles || []).map((p: { user_id: string }) => p.user_id);
      if (!ids.length) return reply({ players: [] });
      const [{ data: wallets, error: walletsError }, { data: presences, error: presencesError }, { data: badges, error: badgesError }] = await Promise.all([
        admin.from("player_wallets").select("user_id,balance").in("user_id", ids),
        admin.from("player_presence").select("user_id,last_seen_at").in("user_id", ids),
        admin.from("player_profile_badges").select("user_id,color").in("user_id", ids),
      ]);
      if (walletsError) throw walletsError;
      if (presencesError) throw presencesError;
      if (badgesError) throw badgesError;
      const walletMap = new Map((wallets || []).map((w: { user_id: string; balance: number }) => [w.user_id, Number(w.balance)]));
      const presenceMap = new Map((presences || []).map((p: { user_id: string; last_seen_at: string }) => [p.user_id, p.last_seen_at]));
      const badgeMap = new Map((badges || []).map((b: { user_id: string; color: string }) => [b.user_id, b.color]));
      const players = (profiles || []).map((p: { user_id: string; username: string; created_at: string }) => {
        const lastSeen = presenceMap.get(p.user_id) || null;
        return { nickname: p.username, player_nickname: p.username,
          balance: walletMap.get(p.user_id) || 0, player_balance: walletMap.get(p.user_id) || 0,
          is_online: !!lastSeen && now - new Date(lastSeen).getTime() <= 90000,
          last_seen_at: lastSeen, created_at: p.created_at, badge_color: badgeMap.get(p.user_id) || null };
      });
      return reply({ players });
    }

    if (mode === "badge_get") {
      const nickname = String(body.nickname || user.user_metadata?.username || "").trim().toLowerCase();
      if (!/^[a-z0-9_]{3,20}$/.test(nickname)) return fail("Некорректный ник.");
      const { data: target, error: targetError } = await admin.from("player_profiles")
        .select("user_id,username").eq("username_normalized", nickname).maybeSingle();
      if (targetError) throw targetError;
      if (!target) return fail("Игрок с таким ником не найден.", 404);
      const { data: badge, error: badgeError } = await admin.from("player_profile_badges")
        .select("color").eq("user_id", target.user_id).maybeSingle();
      if (badgeError) throw badgeError;
      return reply({ nickname: target.username, color: badge?.color || null });
    }

    if (mode === "badge_set" || mode === "badge_remove") {
      const { data: actor, error: actorError } = await admin.from("player_profiles")
        .select("username").eq("user_id", user.id).maybeSingle();
      if (actorError) throw actorError;
      if (!actor) return fail("Профиль администратора не найден.", 403);
      if (String(actor.username).toLowerCase() !== "official") return fail("Нет доступа к панели администратора.", 403);
      const nickname = String(body.nickname || "").trim().toLowerCase();
      if (!/^[a-z0-9_]{3,20}$/.test(nickname)) return fail("Некорректный ник.");
      const { data: target, error: targetError } = await admin.from("player_profiles")
        .select("user_id,username").eq("username_normalized", nickname).maybeSingle();
      if (targetError) throw targetError;
      if (!target) return fail("Игрок с таким ником не найден.", 404);
      if (mode === "badge_remove") {
        const { error } = await admin.from("player_profile_badges").delete().eq("user_id", target.user_id);
        if (error) throw error;
        return reply({ ok: true, nickname: target.username, color: null });
      }
      const color = String(body.color || "");
      if (!["blue", "green", "yellow", "black"].includes(color)) return fail("Неизвестный цвет галочки.");
      const { error } = await admin.from("player_profile_badges").upsert(
        { user_id: target.user_id, color, updated_at: new Date().toISOString() },
        { onConflict: "user_id" }
      );
      if (error) throw error;
      return reply({ ok: true, nickname: target.username, color });
    }

    if (mode === "stars_adjust") {
      const { data: actor, error: actorError } = await admin.from("player_profiles")
        .select("username").eq("user_id", user.id).single();
      if (actorError) throw actorError;
      if (String(actor.username).toLowerCase() !== "official") return fail("Нет доступа к панели администратора.", 403);

      const nickname = String(body.nickname || "").trim().toLowerCase();
      if (!/^[a-z0-9_]{3,20}$/.test(nickname)) return fail("Некорректный ник.");
      const amount = Number(body.amount);
      const direction = String(body.direction || "");
      if (!Number.isSafeInteger(amount) || amount < 1 || amount > 1000000000) return fail("Количество звёзд должно быть целым числом от 1 до 1 000 000 000.");
      if (direction !== "add" && direction !== "remove") return fail("Неизвестное действие со звёздами.");

      const { data: target, error: targetError } = await admin.from("player_profiles")
        .select("user_id,username").eq("username_normalized", nickname).maybeSingle();
      if (targetError) throw targetError;
      if (!target) return fail("Игрок с таким ником не найден.", 404);

      const { data: wallet, error: walletError } = await admin.from("player_wallets")
        .select("balance").eq("user_id", target.user_id).single();
      if (walletError) throw walletError;
      const oldBalance = Number(wallet.balance);
      const newBalance = direction === "add" ? oldBalance + amount : oldBalance - amount;
      if (direction === "remove" && newBalance < 0) return fail("Нельзя забрать больше звёзд, чем есть на балансе. Сейчас у игрока " + oldBalance + " ⭐.");
      if (!Number.isFinite(newBalance) || newBalance < 0) return fail("Не удалось рассчитать новый баланс.");

      const { data: updated, error: updateError } = await admin.from("player_wallets")
        .update({ balance: newBalance }).eq("user_id", target.user_id).select("balance").single();
      if (updateError) throw updateError;
      return reply({ ok: true, nickname: target.username, old_balance: oldBalance, new_balance: Number(updated.balance), direction });
    }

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
