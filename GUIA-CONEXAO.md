# Guia passo a passo: banco de dados + back end do Sinaliza

Escolha **um** caminho de banco. Para entregar amanhã e funcionar na nuvem, o **Caminho B (Supabase)** é o mais simples. O **Caminho A (MySQL Workbench)** serve para mostrar o banco no seu computador.

## 0. Pré-requisitos (uma vez)
1. Instale o **Node.js 20 ou mais novo** (nodejs.org). Teste: `node -v`.
2. Descompacte `sinaliza.zip` e abra um terminal na pasta `backend`.
3. Rode `npm install`.
4. Rode `npm test`. Deve aparecer `# pass 12` e `# fail 0`.

## Caminho A: MySQL no seu computador (Workbench)
1. Abra o **MySQL Workbench** e conecte no seu servidor local (o MySQL precisa estar instalado e ligado).
2. **File > Open SQL Script...** e escolha `backend/sql/mysql_workbench_completo.sql`.
3. Clique no **raio** (Execute). Ao final, a última tabela de resultado mostra: categories 5, signs 25, lessons 5, lesson_signs 23, phrases 29, users 0, sessions 0.
4. No painel Schemas, atualize (setas) e confira o banco `sinaliza` com 10 tabelas.
5. Na pasta `backend`, copie `.env.example` para `.env` e preencha:
   ```
   DB_PROVIDER=mysql
   DATABASE_URL=mysql://root:SUA_SENHA@localhost:3306/sinaliza
   ```
   Se a senha tiver caracteres como `@ : / # ?`, troque por código (`@` vira `%40`, `#` vira `%23`).
6. Rode `npm run check-db`. Esperado: `Conexão: OK`, `Dados: 5 categorias, 25 sinais...` e `Contas: tabelas users e sessions OK`.
7. Rode `npm start` e abra http://localhost:3000. No menu deve aparecer **"Conectado (banco: mysql)"**.
8. Prove que grava: favorite um sinal e, no Workbench, rode `SELECT * FROM favorites;`. Crie uma conta e rode `SELECT id, name, email FROM users;`.

## Caminho B: Supabase (nuvem, recomendado)
1. Crie um projeto em supabase.com (guarde a senha do banco).
2. Menu **SQL Editor > New query**, cole todo o conteúdo de `backend/sql/supabase_schema.sql` e clique em **Run**. Deve dizer "Success".
3. Menu **Project Settings > API**. Copie a **Project URL** e a chave **service_role** (não use a anon).
4. No `.env` da pasta `backend`:
   ```
   DB_PROVIDER=supabase
   SUPABASE_URL=https://xxxx.supabase.co
   SUPABASE_SERVICE_ROLE_KEY=cole_a_chave_service_role
   ```
5. Rode `npm run seed` (carrega sinais, lições e frases).
6. Rode `npm run check-db`. Esperado: `Conexão: OK`, 25 sinais e `Contas: ... OK`.
7. Rode `npm start`, abra http://localhost:3000 e confira **"Conectado (banco: supabase)"**.
8. Prove que grava: no Supabase, **Table Editor**, abra `favorites` e `users` depois de favoritar e criar conta.

A chave service_role nunca vai no frontend, no GitHub ou em print.

## Publicar o back end no Render
1. Suba a pasta do projeto para um repositório no **GitHub** (o `.env` não deve ir; ele já está fora do Git por segurança, confira).
2. No **Render**: **New > Blueprint**, escolha o repositório (usa o `render.yaml`).
3. Preencha as variáveis secretas pedidas:
   - Supabase: `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` (o `render.yaml` já vem com `DB_PROVIDER=supabase`).
   - MySQL em nuvem: mude `DB_PROVIDER` para `mysql` e preencha `DATABASE_URL`. Um MySQL no seu PC **não** é visível pelo Render; use um MySQL de provedor (rode o script `.sql` nele pelo Workbench).
   - `ANTHROPIC_API_KEY` é opcional (só para a IA da Lia).
4. Espere o deploy. O Render testa `/api/health` sozinho.
5. Abra `https://SEU-APP.onrender.com/api/health`. Esperado: `{"status":"ok","provider":"supabase","database":"ok"}`.
6. Abra o endereço principal do app. No plano gratuito o servidor dorme e a primeira abertura demora cerca de um minuto.

## Checklist final antes de entregar
- [ ] `npm test` com 12 passando
- [ ] `/api/health` com `"database":"ok"` e o provider certo (não `memory`)
- [ ] App mostra "Conectado (banco: ...)"
- [ ] Favoritar grava em `favorites`
- [ ] Criar conta grava em `users`; sair e entrar de novo funciona
- [ ] Testado no celular e com o texto grande
- [ ] Chaves e senhas fora do Git

## Se der erro
| Mensagem | Causa provável | Solução |
|---|---|---|
| `ECONNREFUSED` | MySQL desligado ou porta errada | Inicie o serviço MySQL; confira host e porta 3306 |
| `ER_ACCESS_DENIED_ERROR` | Usuário ou senha errados | Confira a `DATABASE_URL` e codifique símbolos da senha |
| `ER_BAD_DB_ERROR` | Banco `sinaliza` não existe | Rode o script `.sql` no Workbench |
| `Table ... doesn't exist` | Script não rodou completo | Rode de novo o `.sql` inteiro (é seguro repetir) |
| `ENOTFOUND` / timeout no Render | Banco local ou firewall | Use banco na nuvem que aceite conexão externa e `MYSQL_SSL=true` |
| `Supabase: ... relation does not exist` | Schema não rodou | Rode `supabase_schema.sql` no SQL Editor |
| `Supabase: Invalid API key` | Chave errada | Use a `service_role` e a URL do mesmo projeto |
| App mostra "Modo offline" | Servidor não respondeu | Veja se `npm start` está rodando e abra pelo endereço do servidor, não pelo arquivo |
| App mostra "Servidor de teste (sem banco)" | `DB_PROVIDER=memory` | Mude para mysql ou supabase e reinicie |
