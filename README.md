# Sinaliza

Aplicativo web de acessibilidade para pessoas surdas e com deficiência auditiva.

**Recursos:** dicionário de sinais com busca e favoritos, alfabeto e soletração, lições com quiz, cartões de comunicação em tela cheia, legendas ao vivo (fala para texto), alerta visual e por vibração para sons altos, painel de acessibilidade (texto até 200%, alto contraste, tema claro/escuro, menos animação, mais espaçamento) e instalação como app (PWA).

**Tecnologias:** HTML5, CSS3, JavaScript ES6 (módulos), Node.js + Express, MySQL ou Supabase (Postgres), deploy no Render.

## Estrutura

```
frontend/        HTML, CSS e JS do app (sem etapa de build)
backend/
  src/server.js  Servidor Express: API em /api e frontend estático
  src/db/        memory.js, mysql.js e supabase.js (mesma interface)
  sql/           mysql_workbench_completo.sql (use no Workbench), mysql_schema.sql e supabase_schema.sql
  data/          seed.json (conteúdo inicial)
  scripts/       seed.js (carrega o banco) e build.js (gera o protótipo)
  test/          testes automatizados da API
docs/            diagrama-banco.png (diagrama das tabelas)
prototype/       sinaliza-prototipo.html (arquivo único, abre com duplo clique)
render.yaml      Configuração de deploy no Render
```

## Rodar localmente

```bash
cd backend
npm install
cp .env.example .env     # DB_PROVIDER=memory funciona sem banco nenhum
npm start                # http://localhost:3000
npm test
```

O microfone (legendas e alerta de som) exige `https` ou `localhost`.

## Escolher o banco de dados

Defina `DB_PROVIDER` no `.env` (ou no painel do Render):

| Valor | Quando usar | Variáveis |
|---|---|---|
| `memory` | Testes e demonstração. Dados somem ao reiniciar. | nenhuma |
| `supabase` | Produção com Postgres gerenciado. | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` |
| `mysql` | Produção com MySQL/MariaDB. | `DATABASE_URL` (ou `MYSQL_*`), `MYSQL_SSL` |

### Supabase
1. Crie um projeto em supabase.com.
2. No **SQL Editor**, rode `backend/sql/supabase_schema.sql`.
3. Em **Project Settings > API**, copie a URL e a chave `service_role` para as variáveis.
4. `DB_PROVIDER=supabase npm run seed` carrega os sinais, lições e frases.

A chave `service_role` ignora o RLS. Use apenas no servidor, nunca no frontend nem em repositório público. As tabelas de usuário têm RLS ligado e nenhuma policy, então só o servidor acessa.

### MySQL (com o MySQL Workbench)
1. Abra o MySQL Workbench e conecte-se ao seu servidor (MySQL 8.0+ ou MariaDB 10.5+).
2. **File > Open SQL Script...** e escolha `backend/sql/mysql_workbench_completo.sql`.
3. Clique no raio (Execute). O script cria o banco `sinaliza`, as 10 tabelas, uma visão de progresso e carrega os sinais, lições e frases. Pode rodar de novo sem duplicar dados.
4. Atualize o painel Schemas e abra `sinaliza`. Para ver o diagrama no Workbench: **Database > Reverse Engineer...**
5. Configure o app: `DB_PROVIDER=mysql` e `DATABASE_URL=mysql://usuario:senha@host:3306/sinaliza`.

Em produção, crie um usuário só para o app (há um exemplo comentado no fim do script) em vez de usar o root. Se mudar o conteúdo em `backend/data/seed.json`, gere o script de novo com `npm run export-sql`. O diagrama das tabelas está em `docs/diagrama-banco.png`.

Alternativa sem Workbench: com `DB_PROVIDER=mysql`, o comando `npm run seed` cria as tabelas e carrega o conteúdo.

## Como saber se o banco está funcionando

1. **Pelo terminal:** `cd backend && npm run check-db` mostra o provedor, se a conexão funciona e quantos sinais, lições e frases existem.
2. **Pelo servidor:** abra `/api/health`. O resultado esperado é `{"status":"ok","provider":"mysql","database":"ok"}`. Se `provider` for `memory`, não há banco: os dados somem ao reiniciar.
3. **Pelo app:** o aviso no menu mostra "Conectado (banco: mysql)". "Servidor de teste (sem banco)" significa modo memória, e "Modo offline" significa que o servidor não respondeu.
4. **Pelo Workbench:** favorite um sinal no app e rode `SELECT * FROM favorites;`. A linha nova deve aparecer.

## Local ou nuvem?

Um MySQL no seu computador só é acessível por ele. O app publicado no Render roda em outra máquina e não alcança o seu `localhost`. Para funcionar na nuvem, o banco também precisa estar na nuvem e aceitar conexões do Render:

- **Supabase** (Postgres): já está pronto no projeto (`DB_PROVIDER=supabase`), tem plano gratuito e é o caminho mais simples.
- **MySQL na nuvem:** use um provedor de MySQL gerenciado (por exemplo AWS RDS, Google Cloud SQL, Aiven ou Railway; confira preços e planos gratuitos atuais). Crie o banco, rode `mysql_workbench_completo.sql` nele pelo Workbench e use a `DATABASE_URL` do provedor, com `MYSQL_SSL=true`.

O Workbench conecta tanto no banco local quanto no da nuvem. Basta criar uma nova conexão com o host, usuário e senha do provedor.

## Publicar no Render

1. Suba o projeto para um repositório no GitHub.
2. No Render: **New > Blueprint** e escolha o repositório (usa o `render.yaml`).
3. Preencha as variáveis marcadas como secretas no painel.
4. Rode o seed uma vez (pelo seu computador, com as variáveis do banco de produção).
5. O Render usa `/api/health` para verificar o serviço.

No plano gratuito o serviço dorme após inatividade, e a primeira requisição pode demorar. O app continua funcionando com dados locais enquanto isso.

## API

| Método | Rota | Descrição |
|---|---|---|
| GET | `/api/health` | Estado do servidor e do banco |
| GET | `/api/categories` | Categorias |
| GET | `/api/signs?q=&category=&limit=` | Sinais (busca ignora acentos) |
| GET | `/api/signs/:id` | Um sinal |
| GET | `/api/lessons` | Lições |
| GET | `/api/phrases` | Frases dos cartões |
| GET/PUT/DELETE | `/api/users/:userId/favorites[/:signId]` | Favoritos |
| GET/POST | `/api/users/:userId/attempts` | Pontuações de quiz |
| DELETE | `/api/users/:userId` | Apaga os dados do usuário |
| POST | `/api/assistant` | Pergunta à Lia (IA). Retorna 503 sem `ANTHROPIC_API_KEY` |
| POST | `/api/feedback` | Envia sugestão |
| POST | `/api/auth/register` | Cria conta (`name`, `email`, `password`, `anonymousId` opcional) e já entra |
| POST | `/api/auth/login` | Entra (`email`, `password`). Retorna `token` e `user` |
| POST | `/api/auth/logout` | Encerra a sessão do token enviado |
| GET/DELETE | `/api/auth/me` | Dados da conta logada / exclui a conta e seus dados |

`userId` é um código anônimo (UUID) gerado no aparelho. O login é **opcional**: o app abre normal, sem tela de entrada. Quem cria conta passa a usar o id da conta, e as rotas `/api/users/:id/...` dessa conta exigem o cabeçalho `Authorization: Bearer <token>`. Códigos anônimos continuam funcionando sem token.

## Contas (opcionais)

- **Onde fica:** tabelas `users` (nome, e-mail, hash da senha) e `sessions` (hash do token, validade de 30 dias), no MySQL, no Supabase e também no modo memória. Rode de novo `mysql_workbench_completo.sql` (ou o `supabase_schema.sql`) para criá-las; o script não apaga nada.
- **Senha:** nunca é guardada. O servidor grava só o hash `scrypt` (com sal). O token de login também é guardado só como hash SHA-256.
- **O que muda para quem entra:** favoritos e pontuações feitos antes no aparelho são movidos para a conta, e passam a aparecer em qualquer aparelho em que a pessoa entrar. Ao sair, o aparelho é limpo para a próxima pessoa.
- **Exclusão:** "Excluir minha conta" (em Minha conta) apaga conta, sessões, favoritos e pontuações. Sugestões enviadas ficam, sem identificação.
- **Proteções:** mensagem de erro igual para e-mail inexistente e senha errada, limite de tentativas por endereço e senha de 8 a 128 caracteres.
- **Ver no Workbench:** `SELECT id, name, email, created_at, last_login_at FROM users;`
- **Ainda não existe:** recuperação de senha por e-mail e confirmação de e-mail. Exigem um serviço de envio de e-mail.
- **Cadastro offline:** criar conta e entrar precisam do servidor. Sem ele, o app segue funcionando sem conta.

## Lia, a assistente com boneca 2D

Botão no canto da tela que abre uma conversa. A Lia responde por texto (sempre) e, se a opção estiver ligada, sinaliza com uma boneca 2D em SVG.

- **IA:** defina `ANTHROPIC_API_KEY` no servidor (e, se quiser, `ASSISTANT_MODEL`). O servidor envia a pergunta e o catálogo de sinais à API da Anthropic e só aceita ids de sinais que existem. Sem a chave, ou sem servidor, a Lia responde procurando palavras no catálogo, sem IA. A chave nunca vai para o navegador.
- **Sinais animados:** `frontend/js/avatar.js` tem o esqueleto da boneca (braços articulados e três formas de mão) e `SIGN_MOTIONS`, com quadros-chave por id de sinal. Hoje há 4 demonstrações (oi, tchau, sim, não), **não revisadas por intérpretes**. Para adicionar um sinal, crie os quadros-chave, teste com uma pessoa fluente em Libras e só então mantenha na lista.
- **Limite:** esta boneca não traduz frases livres para Libras. Tradução automática de texto para Libras exige um tradutor com animações validadas (como o VLibras, do governo federal). Avalie integrá-lo.

## Antes de publicar de verdade

- **Conteúdo de Libras:** os sinais são exemplos escritos para demonstrar o app. Substitua por vídeos e descrições revisados por intérpretes e pessoas surdas fluentes. Grave a URL em `video_url` e marque `validated = true`. No Supabase, use um bucket público do Storage.
- **Contas de usuário:** o login próprio já existe (veja "Contas"). Antes de publicar, use sempre `https`, adicione recuperação de senha e informe na política de privacidade que nome e e-mail são guardados.
- **Alerta de som:** mede só volume e não identifica o tipo de som. Não use como único aviso de segurança.
- **Legendas ao vivo:** usam o reconhecimento de voz do navegador (Chrome/Edge), que pode enviar áudio a um serviço online.
- **Privacidade (LGPD):** informe no app quais dados são guardados e por quê. O botão "Apagar meus dados" remove favoritos e pontuações, e "Excluir minha conta" remove também o cadastro.
- **Imagens do alfabeto:** coloque `A.png` a `Z.png` em uma pasta e aponte `ALPHABET_IMAGE_BASE` em `frontend/config.js`.
