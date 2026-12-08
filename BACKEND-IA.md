# AVI + EDI V12.1 — Backend na Cloudflare

## Arquitetura
- O Worker `worker-edi-v12.1.js` atende `POST /api/agent/execute`.
- Os demais caminhos são servidos pelo binding `ASSETS` a partir da raiz do repositório.
- O frontend chama a rota relativa `/api/agent/execute`, portanto o site e a API usam a mesma origem.

## Configuração no Worker `tecnologia-avi`

### Secrets (tipo Secret)
- `OPENAI_API_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`

### Variables (texto)
- `SUPABASE_URL=https://piagfpnjiwpngbikkkfp.supabase.co`
- `SUPABASE_ANON_KEY` = chave publishable/anon ativa do projeto
- `ALLOWED_ORIGINS=https://tecnologia-avi.onsite-limavirtual.workers.dev`
- `OPENAI_MODEL=gpt-6.2-sol` (pode ser trocado por outro modelo habilitado na conta)

Após cadastrar as variáveis e Secrets, salve e implante a nova versão.

## Segurança
- A chave OpenAI e a chave service_role são lidas apenas no servidor.
- O Worker valida o JWT Supabase e consulta a associação ativa em `avi_edi_memberships`.
- Papéis permitidos: owner, admin, editor e auditor.
- O corpo da requisição e o tamanho da missão são limitados.
- Respostas não são armazenadas pela OpenAI (`store:false`).
- A API não executa deploys, compras, mensagens ou ações irreversíveis.

## Observações
- O backend não foi considerado operacional até que Secrets/Variables sejam cadastradas e o teste autenticado seja aprovado.
- Não compartilhe chaves pelo GitHub, HTML ou chat.
- O modelo `gpt-6.2-sol` é a configuração inicial de custo mais moderado; ajuste `OPENAI_MODEL` se desejar outro modelo disponível.
