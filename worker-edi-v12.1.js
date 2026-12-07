// AVI + EDI V12.1 — Motor único de orquestração autônoma supervisionada
// Cloudflare Worker. Secrets: OPENAI_API_KEY, SUPABASE_SERVICE_ROLE_KEY
// Vars: SUPABASE_URL, SUPABASE_ANON_KEY, ALLOWED_ORIGIN, OPENAI_MODEL
const cors = origin => ({'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type, Authorization','Vary':'Origin'});
const json=(obj,status,origin)=>new Response(JSON.stringify(obj),{status,headers:{...cors(origin),'Content-Type':'application/json; charset=utf-8'}});
async function ask(env, input, tools=[]) {
  const payload={model:env.OPENAI_MODEL||'gpt-6.2-astra',input,store:false};
  if(tools.length){payload.tools=tools;payload.tool_choice='auto';}
  const r=await fetch('https://api.openai.com/v1/responses',{method:'POST',headers:{Authorization:'Bearer '+env.OPENAI_API_KEY,'Content-Type':'application/json'},body:JSON.stringify(payload)});
  const data=await r.json(); if(!r.ok) throw new Error(data.error?.message||'Falha no provedor de IA');
  const blocks=(data.output||[]).filter(x=>x.type==='message').flatMap(x=>x.content||[]).filter(x=>x.type==='output_text');
  return {text:blocks.map(x=>x.text).join('\n\n'),id:data.id,model:data.model,sources:blocks.flatMap(x=>(x.annotations||[]).filter(a=>a.type==='url_citation').map(a=>({title:a.title||a.url,url:a.url}))) };
}
export default {async fetch(req,env){
 const origin=req.headers.get('Origin')||'', allowed=env.ALLOWED_ORIGIN||'';
 if(req.method==='OPTIONS') return new Response(null,{status:204,headers:cors(allowed||origin)});
 if(origin&&allowed&&origin!==allowed) return json({error:'Origem não autorizada'},403,allowed);
 if(req.method!=='POST'||new URL(req.url).pathname!=='/api/agent/execute') return json({error:'Rota não encontrada'},404,allowed||origin);
 try{
  const auth=req.headers.get('Authorization')||''; if(!auth.startsWith('Bearer ')) return json({error:'Sessão autenticada obrigatória'},401,allowed||origin);
  if(!env.SUPABASE_URL||!env.SUPABASE_ANON_KEY||!env.SUPABASE_SERVICE_ROLE_KEY||!env.OPENAI_API_KEY) return json({error:'Variáveis do servidor incompletas'},503,allowed||origin);
  const token=auth.slice(7), supa=env.SUPABASE_URL;
  const ur=await fetch(supa+'/auth/v1/user',{headers:{apikey:env.SUPABASE_ANON_KEY,Authorization:'Bearer '+token}}); if(!ur.ok)return json({error:'Sessão Supabase inválida ou expirada'},401,allowed||origin);
  const user=await ur.json(), body=await req.json(), task=String(body.task||'').trim(), org=String(body.orgId||'');
  if(task.length<8||task.length>12000)return json({error:'A missão deve ter entre 8 e 12.000 caracteres'},400,allowed||origin);
  if(!org)return json({error:'Selecione uma organização ativa'},400,allowed||origin);
  const mr=await fetch(supa+'/rest/v1/avi_edi_memberships?select=role,status&org_id=eq.'+encodeURIComponent(org)+'&user_id=eq.'+encodeURIComponent(user.id),{headers:{apikey:env.SUPABASE_SERVICE_ROLE_KEY,Authorization:'Bearer '+env.SUPABASE_SERVICE_ROLE_KEY}});
  if(!mr.ok)return json({error:'Falha ao validar associação organizacional'},403,allowed||origin);
  const memberships=await mr.json(), role=memberships[0]?.role;
  if(!memberships.length||memberships[0].status!=='active'||!['owner','admin','editor','auditor'].includes(role))return json({error:'Perfil sem permissão para executar missões'},403,allowed||origin);
  const mode=String(body.mode||'full'), useSearch=Boolean(body.webSearch);
  const base='Você é o agente central AVI + EDI. Responda em português brasileiro. Seja rigoroso, não invente fontes, fatos, testes, arquivos, imagens, integrações ou ações. Diferencie plano, execução, evidência e pendência. Não revele raciocínio privado; apresente decisões, etapas e justificativas resumidas. Não realize ações externas irreversíveis.';
  const timeline=[];
  // Etapa 1: planejamento estruturado
  const plan=await ask(env,[{role:'system',content:base+' Você é o PLANEJADOR. Converta a solicitação em objetivo, entregáveis, requisitos, sequência de trabalho, riscos e critérios de aceite. Identifique quais tarefas exigem ferramentas externas e quais exigem aprovação humana. Retorne plano operacional claro.'},{role:'user',content:'Modo: '+mode+'\nMissão: '+task}]);
  timeline.push({stage:'planning',status:'completed',response_id:plan.id});
  // Etapa 2: execução, com busca opcional
  const tools=useSearch?[{type:'web_search'}]:[];
  const work=await ask(env,[{role:'system',content:base+' Você é o EXECUTOR. Siga o plano. Produza o entregável mais completo possível no formato solicitado. Se houver pesquisa, utilize a ferramenta de busca e cite fontes efetivamente consultadas. Para artefatos binários ou imagens que não possa materializar, entregue conteúdo-fonte, especificações e declare claramente a limitação. Não afirme que criou um arquivo baixável sem tê-lo criado.'},{role:'user',content:'MISSÃO:\n'+task+'\n\nPLANO APROVADO PARA EXECUÇÃO:\n'+plan.text+'\n\nExigência de aprovação para ação externa: '+(body.approvalRequired!==false?'sim':'não, apenas para ações reversíveis permitidas')}],tools);
  timeline.push({stage:'execution',status:'completed',response_id:work.id});
  // Etapa 3: revisão independente
  const review=await ask(env,[{role:'system',content:base+' Você é o AUDITOR independente. Compare o pedido e o plano com o resultado. Identifique erros, omissões, afirmações sem fonte, inconsistências e critérios não atendidos. Se houver correções necessárias, forneça uma lista objetiva. Classifique como APROVÁVEL ou PRECISA_CORREÇÃO. Não presuma que a pesquisa ou arquivos existem além das evidências apresentadas.'},{role:'user',content:'PEDIDO:\n'+task+'\n\nPLANO:\n'+plan.text+'\n\nRESULTADO DO EXECUTOR:\n'+work.text+'\n\nFontes registradas: '+JSON.stringify(work.sources)}]);
  timeline.push({stage:'review',status:'completed',response_id:review.id});
  let finalText=work.text, revision=null, finalReview=review.text;
  if(/PRECISA_CORREÇÃO|PRECISA DE CORREÇÃO|REPROVADO/i.test(review.text)){
    revision=await ask(env,[{role:'system',content:base+' Você é o REVISOR-EXECUTOR. Corrija o resultado com base nas observações do auditor. Preserve o que está correto, corrija lacunas e explicite o que não pode ser resolvido sem ferramenta ou aprovação.'},{role:'user',content:'PEDIDO:\n'+task+'\n\nRESULTADO ORIGINAL:\n'+work.text+'\n\nPARECER DO AUDITOR:\n'+review.text}]);
    finalText=revision.text; timeline.push({stage:'correction',status:'completed',response_id:revision.id});
    const second=await ask(env,[{role:'system',content:base+' Faça uma verificação final breve. Informe APROVÁVEL ou PENDENTE e enumere limitações restantes. Não aprove sem evidência.'},{role:'user',content:'Pedido: '+task+'\nResultado corrigido: '+finalText}]);
    finalReview=second.text; timeline.push({stage:'final_review',status:'completed',response_id:second.id});
  }
  const sources=[...plan.sources,...work.sources,...(revision?.sources||[])].filter((s,i,a)=>a.findIndex(x=>x.url===s.url)===i);
  return json({status:'orchestration_completed_review_required',output_text:finalText,plan:plan.text,audit:finalReview,sources,timeline,iterations:revision?2:1,model:work.model,org_id:org,user_id:user.id,approval_required:body.approvalRequired!==false,created_at:new Date().toISOString(),limitations:['Orquestração textual em múltiplas etapas; não equivale a execução de código arbitrário.','Não cria automaticamente imagens, PDFs ou arquivos binários nesta versão.','Ações externas irreversíveis continuam fora do escopo automático.','A revisão do modelo é auxiliar; não substitui validação humana especializada.']},200,allowed||origin);
 }catch(e){return json({error:'Orquestração não concluída: '+e.message},502,allowed||origin)}
}};
