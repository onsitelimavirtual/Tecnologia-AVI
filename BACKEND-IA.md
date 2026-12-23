# AVI + EDI V12.1 — Backend na Cloudflare

## Arquitetura
- O Worker `worker-edi-v12.1.js` atende `POST /api/agent/execute`.
- Os demais caminhos são servidos pelo binding `ASSETS` a partir da raiz do repositório.
- No `workers.dev`, o frontend chama a rota relativa `/api/agent/execute` (mesma origem). No domínio oficial `avi-edi.limavirtual.com.br` (GitHub Pages), o frontend chama `https://tecnologia-avi.onsite-limavirtual.workers.dev/api/agent/execute`; por isso a origem oficial precisa estar em `ALLOWED_ORIGINS`.

- Nas Redirect URLs do Supabase Auth devem constar `https://avi-edi.limavirtual.com.br/**` e `https://tecnologia-avi.onsite-limavirtual.workers.dev/**`, para o retorno OAuth não cair no Site URL compartilhado.
- O provedor é selecionado por variável de ambiente, sem expor chaves ao navegador.

## Configuração recomendada: Gemini com cota gratuita

### Secrets (tipo Secret)
- `GEMINI_API_KEY` = chave criada no Google AI Studio
- `SUPABASE_SERVICE_ROLE_KEY` = chave secreta de serviço do Supabase

### Variables (texto)
- `AI_PROVIDER=gemini`
- `AI_MODEL=gemini-3.1-flash-lite`
- `SUPABASE_URL=https://piagfpnjiwpngbikkkfp.supabase.co`
- `SUPABASE_ANON_KEY` = chave publishable/anon ativa do projeto
- `ALLOWED_ORIGINS=https://avi-edi.limavirtual.com.br,https://tecnologia-avi.onsite-limavirtual.workers.dev`

O perfil Gemini é o padrão. A disponibilidade de modelos, cotas e limites gratuitos depende da conta, região e regras atuais do Google. A documentação oficial informa que há níveis gratuitos para modelos selecionados; conteúdo enviado no nível gratuito pode ser usado para melhoria dos produtos do Google. Confira os limites antes de uso comercial: https://ai.google.dev/gemini-api/docs/pricing

## Alternar para OpenAI

Para usar OpenAI, configure:
- Secret `OPENAI_API_KEY`
- Variable `AI_PROVIDER=openai`
- Variable opcional `OPENAI_MODEL=gpt-6.2-sol`

A chave OpenAI permanece opcional quando `AI_PROVIDER=gemini`. O uso da API OpenAI é cobrado separadamente conforme consumo. Não há fallback automático entre provedores, para impedir cobranças inesperadas.

## Pesquisa na web
- O perfil OpenAI aceita `webSearch=true` e usa a ferramenta web_search da Responses API.
- No perfil Gemini gratuito atual, solicitações com pesquisa na web são recusadas de forma explícita; desative a opção de pesquisa ou altere o provedor para OpenAI.
- O perfil Gemini não retorna citações de pesquisa externas nesta implementação.

## Publicação
1. Salve os Secrets e Variables no Worker `tecnologia-avi`.
2. Faça novo deploy da versão atualizada do repositório.
3. Entre no AVI + EDI, autentique-se, selecione uma organização e teste uma missão curta sem pesquisa na web.
4. Verifique os logs do Worker se houver erro. Nunca compartilhe chaves em capturas de tela.

## Segurança e limites
- A chave Gemini/OpenAI e a chave `service_role` são lidas apenas no servidor.
- O Worker valida o JWT Supabase e consulta a associação ativa em `avi_edi_memberships`.
- Papéis permitidos: owner, admin, editor e auditor.
- O corpo da requisição e o tamanho da missão são limitados.
- Respostas OpenAI usam `store:false`; a política de retenção do provedor Gemini segue as condições do plano Google AI Studio.
- A API não executa deploys, compras, mensagens ou ações irreversíveis.
- Cada missão usa pelo menos três chamadas ao modelo (planejamento, execução e auditoria), podendo usar mais duas para correção e revisão final. Isso consome cota em cada etapa.
- O backend só deve ser considerado operacional depois de um teste autenticado real.

## Observações
- Esta é uma orquestração textual supervisionada. A revisão da IA não substitui validação humana especializada.
- Não compartilhe chaves pelo GitHub, HTML ou chat.
