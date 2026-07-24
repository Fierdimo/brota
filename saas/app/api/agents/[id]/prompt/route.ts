import { NextResponse } from "next/server";
import { ALLOWED_AGENT_MODELS, isAllowedAgentModel } from "@/lib/ai/llm";
import { createClient } from "@/lib/supabase/server";
import { getAgent } from "@/lib/agents";
import { getAgentPrompt, upsertAgentPrompt, initAgentPrompt, DEFAULT_PROMPTS } from "@/lib/prompts";

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Params) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await params;
  const agent = await getAgent(user.id, id);
  if (!agent) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  let prompt = await getAgentPrompt(id);

  // Auto-crear prompt desde defaults si no existe
  if (!prompt) {
    prompt = await initAgentPrompt(id, agent.type);
  }

  // Auto-migrar modelos viejos a Moonshot
  if (prompt && (prompt.model === "gpt-4o-mini" || prompt.model === "gpt-4o")) {
    const newModel = prompt.model === "gpt-4o" ? "moonshot-v1-128k" : "moonshot-v1-8k";
    await upsertAgentPrompt(id, { model: newModel });
    prompt = { ...prompt, model: newModel };
  }

  const template = DEFAULT_PROMPTS[agent.type];
  const basePrompt = template?.system_prompt || "";

  // Auto-migrar: si el system_prompt guardado NO empieza con el template actual del tipo,
  // significa que DEFAULT_PROMPTS cambió desde que se creó este agente (ej. un fix de
  // prompt). Reconstruir con el template nuevo + el sub_prompt propio del usuario, para
  // los 5 tipos por igual — antes esto solo corría para "support".
  if (prompt && basePrompt && !prompt.system_prompt.startsWith(basePrompt)) {
    // Extraer sub_prompt viejo (todo lo que esté después del viejo base)
    let oldSubPrompt = "";
    const configIdx = prompt.system_prompt.indexOf("## Configuración adicional del agente");
    if (configIdx >= 0) {
      oldSubPrompt = prompt.system_prompt.slice(configIdx + "## Configuración adicional del agente".length).trim();
    }
    const newSystemPrompt = `${basePrompt}${oldSubPrompt ? `\n\n## Configuración adicional del agente\n\n${oldSubPrompt}` : ""}`.trim();
    await upsertAgentPrompt(id, { system_prompt: newSystemPrompt });
    prompt = { ...prompt, system_prompt: newSystemPrompt };
  }

  // Extraer sub-prompt: si el system_prompt empieza con el base, el resto es sub-prompt
  let subPrompt = "";
  if (prompt.system_prompt.startsWith(basePrompt)) {
    const suffix = prompt.system_prompt.slice(basePrompt.length).trim();
    // Remover header de knowledge/memory si existe
    const knowledgeIdx = suffix.indexOf("## Conocimiento");
    const memoryIdx = suffix.indexOf("## Memoria");
    const cutIdx = Math.min(
      knowledgeIdx >= 0 ? knowledgeIdx : Infinity,
      memoryIdx >= 0 ? memoryIdx : Infinity
    );
    subPrompt = cutIdx < Infinity ? suffix.slice(0, cutIdx).trim() : suffix.trim();
  }

  return NextResponse.json({
    prompt: {
      ...prompt,
      sub_prompt: subPrompt,
      base_prompt: basePrompt,
    }
  });
}

export async function PUT(req: Request, { params }: Params) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await params;
  const agent = await getAgent(user.id, id);
  if (!agent) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  const body = await req.json();
  const { sub_prompt, system_prompt, user_prompt_template, temperature, max_tokens, model } = body;

  // Sin validar, se podía guardar un modelo que la cuenta no ofrece y el agente
  // quedaba roto en silencio: el error recién aparecía cuando un cliente escribía.
  if (model !== undefined && !isAllowedAgentModel(model)) {
    return NextResponse.json(
      { error: `Modelo no permitido: ${model}. Válidos: ${ALLOWED_AGENT_MODELS.join(", ")}` },
      { status: 400 },
    );
  }

  // Si envían sub_prompt, concatenar con el base
  let finalSystemPrompt = system_prompt;
  if (sub_prompt !== undefined) {
    const template = DEFAULT_PROMPTS[agent.type];
    if (template) {
      finalSystemPrompt = `${template.system_prompt}\n\n## Configuración adicional del agente\n\n${sub_prompt}`.trim();
    }
  }

  try {
    // Inicializar antes de tocar nada: el upsert es parcial, así que un PUT con
    // solo `{ model }` sobre un agente que nunca corrió creaba la fila con
    // `system_prompt` en null. Después runAgent hacía renderTemplate(null) y el
    // agente moría con "Cannot read properties of null (reading 'replace')" —
    // un error que no dice nada de lo que realmente pasó.
    if (!(await getAgentPrompt(id))) await initAgentPrompt(id, agent.type);

    const prompt = await upsertAgentPrompt(id, {
      ...(finalSystemPrompt !== undefined && { system_prompt: finalSystemPrompt }),
      ...(user_prompt_template !== undefined && { user_prompt_template }),
      ...(temperature !== undefined && { temperature }),
      ...(max_tokens !== undefined && { max_tokens }),
      ...(model !== undefined && { model }),
    });
    return NextResponse.json({ prompt });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Error" },
      { status: 500 }
    );
  }
}
