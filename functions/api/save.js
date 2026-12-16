export async function onRequestPost({ request, env }) {
  if (!env.DB) return new Response("KV غير مربوط", { status: 500 });
  const { type, text } = await request.json();
  if (!["report", "share"].includes(type) || !text || text.length > 60000)
    return new Response("bad request", { status: 400 });
  const id = crypto.randomUUID();
  await env.DB.put(`${type}:${id}`, text);
  return Response.json({ id });
}

export async function onRequestGet({ request, env }) {
  const id = new URL(request.url).searchParams.get("id");
  const text = env.DB ? await env.DB.get(`share:${id}`) : null;
  return Response.json({ text });
}
