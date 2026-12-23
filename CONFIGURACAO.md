# AVI + EDI V12.1 — Release unificada

## Fonte única de versão
- Produto: AVI + EDI V12.1
- Interface: V12.1
- Motor central: V12.1
- Orquestrador de missões: V12.1
- Worker/API: V12.1
- Não publicar arquivos V11.x ou V12.0 junto desta edição.

## Arquivos desta edição
- `index.html` — interface consolidada AVI + EDI.
- `worker-edi-v12.1.js` — backend de orquestração supervisionada.
- `CONFIGURACAO.md` — instruções de implantação.
- `RELATORIO_QA.md` — escopo e validações desta consolidação.

## Implantação
1. Publique o Worker com a rota `/api/agent/execute`.
2. Configure secrets: `GEMINI_API_KEY` (padrão) e `SUPABASE_SERVICE_ROLE_KEY`; `OPENAI_API_KEY` somente se usar OpenAI.
3. Configure vars: `AI_PROVIDER`, `AI_MODEL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `ALLOWED_ORIGINS`.
4. O HTML já define `window.EDI_V12_CONFIG.endpoint`: rota relativa no `workers.dev` e URL absoluta do Worker no domínio oficial `avi-edi.limavirtual.com.br` (GitHub Pages).
5. Verifique o adaptador de sessão Supabase e a chave da organização ativa no ambiente publicado. Adicione `https://avi-edi.limavirtual.com.br/**` às Redirect URLs do Supabase Auth e a origem oficial ao `ALLOWED_ORIGINS` do Worker.
6. Restrinja `ALLOWED_ORIGINS` aos domínios reais. Nunca inclua secrets no HTML.

## Unificação realizada
- Registro central de release e metadados da interface apontam para V12.1.
- Rótulos e títulos legados V11.1 e V12.0 foram atualizados para V12.1.
- Os motores locais e o motor de missão passam a ser apresentados como componentes da mesma edição V12.1.
- Pacotes de publicação não carregam HTML ou Worker de versões anteriores como arquivos paralelos.
- Identificadores internos de armazenamento e formatos históricos foram preservados quando funcionam como chaves de compatibilidade, não como versão comercial exibida.

## Limites
A autonomia continua sendo orquestração textual supervisionada. Não equivale a execução irrestrita de ferramentas, criação automática de imagens/arquivos binários, deploy, compras ou envio de mensagens. A revisão do modelo não substitui validação humana.

## Configuração e homologação
A implantação depende de configurar o Worker e as variáveis acima. Esta consolidação não executa deploy nem valida credenciais reais.
