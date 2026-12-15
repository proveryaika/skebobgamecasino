import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function hex(buffer: ArrayBuffer) {
  return [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function hmac(key: Uint8Array, value: string) {
  const cryptoKey = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", cryptoKey, new TextEncoder().encode(value)));
}
function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
async function verifyInitData(initData: string, botToken: string) {
  const params = new URLSearchParams(initData);
  const hash = params.get("hash") || "";
  const authDate = Number(params.get("auth_date") || 0);
  if (!hash || !authDate || Math.abs(Date.now() / 1000 - authDate) > 86400) throw new Error("Telegram initData истёк или некорректен");
  params.delete("hash");
  params.sort();
  const dataCheckString = [...params.entries()].map(([k, v]) => `${k}=${v}`).join("\n");
  const secret = await hmac(new TextEncoder().encode("WebAppData"), botToken);
  const calculated = hex(await crypto.subtle.sign(
    "HMAC",
    await crypto.subtle.importKey("raw", secret, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]),
    new TextEncoder().encode(dataCheckString),
  ));
  if (!safeEqual(calculated, hash)) throw new Error("Подпись Telegram initData не прошла проверку");
  const rawUser = params.get("user");
  if (!rawUser) throw new Error("Telegram user отсутствует");
  const user = JSON.parse(rawUser);
  if (!Number.isSafeInteger(Number(user.id))) throw new Error("Некорректный Telegram user id");
  return user;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    if (req.method !== "POST") return new Response(JSON.stringify({ error: "Method not allowed" }), { status: 405, headers: { ...cors, "Content-Type": "application/json" } });
    const botToken = Deno.env.get("TELEGRAM_BOT_TOKEN");
    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!botToken || !url || !serviceKey) throw new Error("На сервере не настроены PearGram secrets");
    const body = await req.json();
    const user = await verifyInitData(String(body.initData || ""), botToken);
    const db = createClient(url, serviceKey, { auth: { persistSession: false } });

    await db.from("peargram_players").upsert({
      telegram_user_id: Number(user.id),
      username: user.username || null,
      first_name: user.first_name || null,
      last_name: user.last_name || null,
      photo_url: user.photo_url || null,
      updated_at: new Date().toISOString(),
    }, { onConflict: "telegram_user_id" });
    await db.from("peargram_wallets").upsert({ telegram_user_id: Number(user.id) }, { onConflict: "telegram_user_id", ignoreDuplicates: true });

    if (body.action === "withdraw") {
      throw new Error("Вывод временно отключён до подключения и проверки официального PearGram payout API.");
      /* const amount = Number(body.amount);
      if (!Number.isSafeInteger(amount) || amount < 2500) throw new Error("Минимальный вывод — 2500 ⭐");
      const { data, error } = await db.rpc("request_peargram_withdrawal", {
        p_telegram_user_id: Number(user.id), p_amount: amount,
      });
      if (error) throw new Error(error.message);
      return new Response(JSON.stringify({ ok: true, withdrawal: data, payout: "pending_manual" }), { headers: { ...cors, "Content-Type": "application/json" } }); */
    }

    const { data: wallet, error } = await db.from("peargram_wallets")
      .select("available_stars,reserved_stars").eq("telegram_user_id", Number(user.id)).single();
    if (error) throw new Error(error.message);
    return new Response(JSON.stringify({
      ok: true,
      user: { id: Number(user.id), username: user.username || null, first_name: user.first_name || null, photo_url: user.photo_url || null },
      wallet,
      withdrawal_minimum: 2500,
      note: "Баланс подтверждается серверным ledger. Автоматический payout ещё не подключён.",
    }), { headers: { ...cors, "Content-Type": "application/json" } });
  } catch (error) {
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : "Internal error" }), {
      status: 400, headers: { ...cors, "Content-Type": "application/json" },
    });
  }
});
