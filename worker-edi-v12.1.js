// AVI + EDI V12.1 — API de orquestração supervisionada
// Provedor selecionável: Gemini (padrão) ou OpenAI.
// Secrets: GEMINI_API_KEY, SUPABASE_SERVICE_ROLE_KEY; OPENAI_API_KEY opcional.
// Vars: AI_PROVIDER, AI_MODEL, SUPABASE_URL, SUPABASE_ANON_KEY, ALLOWED_ORIGINS

const PATH = "/api/agent/execute";
const MAX_BODY = 20_000;
const MAX_TASK = 12_000;
const ROLES = new Set(["owner", "admin", "editor", "auditor"]);

function allowedOrigins(env) {
  const raw = env.ALLOWED_ORIGINS || env.ALLOWED_ORIGIN || "";
  return raw.split(",").map(x => x.trim()).filter(Boolean);
}
function corsHeaders(origin, allowed) {
  const headers = {
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
  if (origin && allowed.includes(origin)) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}
function reply(data, status, origin, allowed) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders(origin, allowed),
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff"
    }
  });
}
function extractOpenAIText(data) {
  return (data.output || [])
    .filter(item => item.type === "message")
    .flatMap(item => item.content || [])
    .filter(part => part.type === "output_text")
    .map(part => part.text || "").join("\n\n").trim();
}
function extractOpenAISources(data) {
  return (data.output || [])
    .filter(item => item.type === "message")
    .flatMap(item => item.content || [])
    .filter(part => part.type === "output_text")
    .flatMap(part => (part.annotations || [])
      .filter(a => a.type === "url_citation" && a.url)
      .map(a => ({ title: a.title || a.url, url: a.url })));
}
function normalizeGeminiInput(input) {
  const system = input.filter(item => item.role === "system").map(item => item.content).join("\n\n");
  const contents = input.filter(item => item.role !== "system").map(item => ({
    role: item.role === "assistant" || item.role === "model" ? "model" : "user",
    parts: [{ text: String(item.content || "") }]
  }));
  return { system, contents };
}
async function askGemini(env, input) {
  const model = env.AI_MODEL || "gemini-3.1-flash-lite";
  const { system, contents } = normalizeGeminiInput(input);
  const url = "https://generativelanguage.googleapis.com/v1beta/models/" +
    encodeURIComponent(model) + ":generateContent";
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": env.GEMINI_API_KEY
    },
    body: JSON.stringify({
      ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
      contents,
      generationConfig: { temperature: 0.35, maxOutputTokens: 1800 }
    }),
    signal: AbortSignal.timeout(55_000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    console.error("Gemini API error", response.status, data.error?.status || "unknown");
    throw new Error(response.status === 400 ? "Solicitação recusada pelo Gemini; verifique o modelo e o conteúdo." :
      response.status === 401 || response.status === 403 ? "Chave ou permissão da API Gemini inválida." :
      response.status === 429 ? "Cota gratuita ou limite de requisições Gemini atingido. Aguarde ou selecione outro provedor." :
      "Falha na API Gemini (HTTP " + response.status + ")");
  }
  const candidate = data.candidates?.[0];
  const text = (candidate?.content?.parts || []).map(part => part.text || "").join("\n").trim();
  if (!text) {
    const reason = candidate?.finishReason || data.promptFeedback?.blockReason;
    throw new Error(reason ? "Gemini não retornou texto (" + reason + ")." : "A API Gemini retornou uma resposta sem texto.");
  }
  return { text, id: data.responseId || null, model, sources: [] };
}
async function askOpenAI(env, input, useSearch = false) {
  const payload = {
    model: env.OPENAI_MODEL || "gpt-6.2-sol",
    input,
    store: false,
    max_output_tokens: 1800
  };
  if (useSearch) {
    payload.tools = [{ type: "web_search" }];
    payload.tool_choice = "auto";
  }
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      "Authorization": "Bearer " + env.OPENAI_API_KEY,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(55_000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    console.error("OpenAI Responses API error", response.status, data.error?.type || "unknown");
    throw new Error(response.status === 401 ? "Chave OpenAI inválida" :
      response.status === 429 ? "Limite ou saldo da API OpenAI atingido" :
      "Falha na API OpenAI (HTTP " + response.status + ")");
  }
  if (data.status && data.status !== "completed") throw new Error("A resposta da IA não foi concluída: " + data.status);
  const text = extractOpenAIText(data);
  if (!text) throw new Error("A API OpenAI retornou uma resposta sem texto");
  return { text, id: data.id, model: data.model, sources: extractOpenAISources(data) };
}
async function ask(env, input, useSearch = false) {
  const provider = String(env.AI_PROVIDER || "gemini").toLowerCase();
  if (provider === "gemini") {
    if (!env.GEMINI_API_KEY) throw new Error("Configure o Secret GEMINI_API_KEY no Worker.");
    if (useSearch) throw new Error("Pesquisa na web não está habilitada neste perfil Gemini gratuito. Desative a pesquisa ou altere AI_PROVIDER para openai.");
    return askGemini(env, input);
  }
  if (provider === "openai") {
    if (!env.OPENAI_API_KEY) throw new Error("Configure o Secret OPENAI_API_KEY para usar OpenAI.");
    return askOpenAI(env, input, useSearch);
  }
  throw new Error("AI_PROVIDER inválido. Use gemini ou openai.");
}
async function getUser(env, token) {
  const response = await fetch(env.SUPABASE_URL.replace(/\/$/, "") + "/auth/v1/user", {
    headers: {
      "apikey": env.SUPABASE_ANON_KEY,
      "Authorization": "Bearer " + token
    },
    signal: AbortSignal.timeout(12_000)
  });
  if (!response.ok) return null;
  const user = await response.json().catch(() => null);
  return user && user.id ? user : null;
}
async function checkMembership(env, orgId, userId) {
  const url = new URL(env.SUPABASE_URL.replace(/\/$/, "") + "/rest/v1/avi_edi_memberships");
  url.searchParams.set("select", "role,status");
  url.searchParams.set("org_id", "eq." + orgId);
  url.searchParams.set("user_id", "eq." + userId);
  const response = await fetch(url, {
    headers: {
      "apikey": env.SUPABASE_SERVICE_ROLE_KEY,
      "Authorization": "Bearer " + env.SUPABASE_SERVICE_ROLE_KEY
    },
    signal: AbortSignal.timeout(12_000)
  });
  if (!response.ok) throw new Error("Não foi possível validar a associação à organização");
  const rows = await response.json();
  const membership = Array.isArray(rows) ? rows[0] : null;
  return Boolean(membership && membership.status === "active" && ROLES.has(membership.role));
}
async function executeMission(req, env, origin, allowed) {
  const auth = req.headers.get("Authorization") || "";
  if (!auth.startsWith("Bearer ")) return reply({ error: "Faça login para executar missões." }, 401, origin, allowed);

  const length = Number(req.headers.get("Content-Length") || 0);
  if (length > MAX_BODY) return reply({ error: "Solicitação excede o limite permitido." }, 413, origin, allowed);
  const raw = await req.text();
  if (raw.length > MAX_BODY) return reply({ error: "Solicitação excede o limite permitido." }, 413, origin, allowed);

  let body;
  try { body = JSON.parse(raw); } catch { return reply({ error: "JSON inválido." }, 400, origin, allowed); }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return reply({ error: "Corpo da solicitação inválido." }, 400, origin, allowed);
  }

  const required = ["SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_URL", "SUPABASE_ANON_KEY"];
  const missing = required.filter(key => !env[key]);
  const requestedProvider = typeof body.provider === "string" ? body.provider.toLowerCase() : "";
  const provider = requestedProvider || String(env.AI_PROVIDER || "gemini").toLowerCase();
  if (!["gemini", "openai"].includes(provider)) return reply({ error: "Provedor inválido. Use gemini ou openai." }, 400, origin, allowed);
  const aiEnv = { ...env, AI_PROVIDER: provider };
  if (provider === "gemini" && !env.GEMINI_API_KEY) missing.push("GEMINI_API_KEY");
  if (provider === "openai" && !env.OPENAI_API_KEY) missing.push("OPENAI_API_KEY");
  if (missing.length) return reply({ error: "Configuração do backend incompleta.", missing }, 503, origin, allowed);
  const task = typeof body.task === "string" ? body.task.trim() : "";
  const orgId = typeof body.orgId === "string" ? body.orgId.trim() : "";
  if (task.length < 8 || task.length > MAX_TASK) return reply({ error: "A missão deve ter entre 8 e 12.000 caracteres." }, 400, origin, allowed);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(orgId)) {
    return reply({ error: "Selecione uma organização válida." }, 400, origin, allowed);
  }

  const user = await getUser(env, auth.slice(7));
  if (!user) return reply({ error: "Sessão Supabase inválida ou expirada." }, 401, origin, allowed);
  const permitted = await checkMembership(env, orgId, user.id);
  if (!permitted) return reply({ error: "Usuário sem associação ativa ou sem permissão para executar missões." }, 403, origin, allowed);

  const mode = String(body.mode || "full").slice(0, 40);
  const useSearch = body.webSearch === true;
  const base = "Você é o agente central AVI + EDI V12.1. Responda em português brasileiro. Não invente fontes, dados, testes, arquivos, imagens, integrações ou ações. Diferencie fatos, inferências, entregáveis e pendências. Não revele raciocínio privado; apresente decisões e justificativas resumidas. Não execute ações externas irreversíveis.";
  const timeline = [];
  const plan = await ask(aiEnv, [
    { role: "system", content: base + " Você é o PLANEJADOR. Estruture objetivo, entregáveis, requisitos, etapas, riscos e critérios de aceite. Identifique dependências e aprovações humanas." },
    { role: "user", content: "Modo: " + mode + "\nMissão: " + task }
  ]);
  timeline.push({ stage: "planning", status: "completed", response_id: plan.id });

  const work = await ask(aiEnv, [
    { role: "system", content: base + " Você é o EXECUTOR. Siga o plano e produza o entregável mais completo possível. Se houver pesquisa, use somente ferramentas realmente disponíveis e cite fontes consultadas. Se não puder materializar arquivos ou imagens, entregue conteúdo-fonte e declare a limitação." },
    { role: "user", content: "MISSÃO:\n" + task + "\n\nPLANO:\n" + plan.text + "\n\nAções externas irreversíveis não estão autorizadas por esta API." }
  ], useSearch);
  timeline.push({ stage: "execution", status: "completed", response_id: work.id });

  const review = await ask(aiEnv, [
    { role: "system", content: base + " Você é o AUDITOR independente. Compare pedido, plano e resultado. Procure erros, omissões, afirmações sem evidência e critérios não atendidos. Sua primeira linha deve ser exatamente 'DECISÃO: PRECISA_CORREÇÃO' ou 'DECISÃO: APROVÁVEL'. Depois explique os motivos. Na dúvida, marque PRECISA_CORREÇÃO." },
    { role: "user", content: "PEDIDO:\n" + task + "\n\nPLANO:\n" + plan.text + "\n\nRESULTADO:\n" + work.text + "\n\nFONTES:\n" + JSON.stringify(work.sources) }
  ]);
  timeline.push({ stage: "review", status: "completed", response_id: review.id });

  let finalText = work.text;
  let finalAudit = review.text;
  let iterations = 1;
  const needsCorrection = /^DECISÃO\s*:\s*PRECISA_CORREÇÃO/im.test(review.text) ||
    /PRECISA_CORREÇÃO|PRECISA DE CORREÇÃO|REPROVADO/i.test(review.text);
  if (needsCorrection) {
    const correction = await ask(aiEnv, [
      { role: "system", content: base + " Você é o REVISOR-EXECUTOR. Corrija o resultado conforme o parecer, sem inventar evidências. Declare pendências não resolvidas." },
      { role: "user", content: "MISSÃO:\n" + task + "\n\nRESULTADO ORIGINAL:\n" + work.text + "\n\nPARECER:\n" + review.text }
    ]);
    finalText = correction.text;
    iterations = 2;
    timeline.push({ stage: "correction", status: "completed", response_id: correction.id });
    const finalCheck = await ask(aiEnv, [
      { role: "system", content: base + " Faça verificação final. Primeira linha exatamente 'DECISÃO: APROVÁVEL' ou 'DECISÃO: PENDENTE'. Enumere limitações e critérios não comprovados." },
      { role: "user", content: "MISSÃO:\n" + task + "\n\nRESULTADO CORRIGIDO:\n" + finalText }
    ]);
    finalAudit = finalCheck.text;
    timeline.push({ stage: "final_review", status: "completed", response_id: finalCheck.id });
  }

  const sources = [...plan.sources, ...work.sources]
    .filter((source, index, all) => all.findIndex(item => item.url === source.url) === index);
  return reply({
    status: "orchestration_completed_review_required",
    provider,
    output_text: finalText,
    plan: plan.text,
    audit: finalAudit,
    sources,
    timeline,
    iterations,
    model: work.model,
    approval_required: true,
    limitations: [
      "Orquestração textual supervisionada; não executa código arbitrário nem ações externas irreversíveis.",
      "Esta versão não materializa automaticamente imagens, PDFs ou outros arquivos binários.",
      "A revisão da IA não substitui validação humana especializada.",
      provider === "gemini" ? "O perfil Gemini gratuito está sujeito às cotas e limites do Google; não há fallback automático para evitar cobranças inesperadas." : "O uso da OpenAI API pode gerar cobrança conforme o consumo."
    ]
  }, 200, origin, allowed);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin") || "";
    // Requisições same-origin ao próprio Worker são permitidas automaticamente.
    // Origens externas continuam dependendo da lista explícita ALLOWED_ORIGINS.
    const allowed = [...new Set([...allowedOrigins(env), url.origin])];
    const isApi = url.pathname === PATH;

    if (isApi && origin && !allowed.includes(origin)) {
      return reply({ error: "Origem não autorizada." }, 403, origin, allowed);
    }
    if (isApi && request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(origin, allowed) });
    }
    if (isApi && request.method !== "POST") {
      return reply({ error: "Método não permitido." }, 405, origin, allowed);
    }
    if (isApi && request.method === "POST") {
      try {
        return await executeMission(request, env, origin, allowed);
      } catch (error) {
        console.error("AVI EDI mission failed", error?.name || "Error");
        const message = error?.name === "TimeoutError" ? "Tempo limite excedido. Tente novamente." :
          (error?.message || "Falha interna na execução.");
        return reply({ error: message }, 502, origin, allowed);
      }
    }
    if (env.ASSETS) return env.ASSETS.fetch(request);
    return new Response("AVI + EDI V12.1", { status: 200 });
  }
};
