// Gera backend/sql/mysql_workbench_completo.sql: banco + tabelas + dados iniciais,
// pronto para abrir e executar no MySQL Workbench.
// Uso: npm run export-sql
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSeed } from '../data/seed.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const sqlDir = path.resolve(here, '../sql');
const DB_NAME = 'sinaliza';

const seed = loadSeed();

// --- Confere se os dados são coerentes antes de gerar o SQL ----------------
const categoryIds = new Set(seed.categories.map((c) => c.id));
const signIds = new Set(seed.signs.map((s) => s.id));
for (const sign of seed.signs) {
  if (!categoryIds.has(sign.category)) throw new Error(`Sinal "${sign.id}" usa categoria inexistente "${sign.category}".`);
}
for (const lesson of seed.lessons) {
  for (const id of lesson.signIds) if (!signIds.has(id)) throw new Error(`Lição "${lesson.id}" usa sinal inexistente "${id}".`);
}

// --- Escrita de valores SQL -------------------------------------------------
const q = (value) => {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'boolean') return value ? '1' : '0';
  if (typeof value === 'number') return String(value);
  return `'${String(value).replace(/\\/g, '\\\\').replace(/'/g, "''")}'`;
};
const rows = (list) => list.map((row) => `  (${row.map(q).join(', ')})`).join(',\n');

const schema = readFileSync(path.join(sqlDir, 'mysql_schema.sql'), 'utf8')
  .replace(/^-- Sinaliza.*\n/, '')
  .trim();

const parts = [];
parts.push(`-- =====================================================================
-- Sinaliza - banco de dados MySQL (script completo para o MySQL Workbench)
-- Gerado por: npm run export-sql  (não edite à mão; mude seed.json e gere de novo)
--
-- Como usar no MySQL Workbench:
--   1. Conecte-se ao seu servidor (Database > Connect to Database).
--   2. File > Open SQL Script... e escolha este arquivo.
--   3. Clique no raio (Execute) para rodar tudo.
--   4. Atualize o painel "Schemas" (ícone de setas) e abra o banco "${DB_NAME}".
--
-- O script pode ser executado mais de uma vez sem duplicar dados.
-- Requer MySQL 8.0+ ou MariaDB 10.5+.
-- =====================================================================

SET NAMES utf8mb4;

CREATE DATABASE IF NOT EXISTS ${DB_NAME}
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;
USE ${DB_NAME};

-- ---------------------------------------------------------------------
-- 1) TABELAS
-- ---------------------------------------------------------------------
${schema}

-- ---------------------------------------------------------------------
-- 2) VISÃO: melhor pontuação de cada pessoa em cada lição
--    (user_id é um código anônimo gerado no aparelho, não identifica ninguém)
-- ---------------------------------------------------------------------
CREATE OR REPLACE VIEW v_progresso_por_licao AS
SELECT
  a.user_id,
  a.lesson_id,
  l.title                              AS licao,
  COUNT(*)                             AS tentativas,
  MAX(ROUND(a.score / a.total * 100))  AS melhor_percentual,
  MAX(a.created_at)                    AS ultima_tentativa
FROM attempts a
JOIN lessons l ON l.id = a.lesson_id
GROUP BY a.user_id, a.lesson_id, l.title;

-- ---------------------------------------------------------------------
-- 3) DADOS INICIAIS
-- ---------------------------------------------------------------------
INSERT INTO categories (id, name, icon, sort_order) VALUES
${rows(seed.categories.map((c) => [c.id, c.name, c.icon, c.sortOrder]))}
ON DUPLICATE KEY UPDATE name = VALUES(name), icon = VALUES(icon), sort_order = VALUES(sort_order);

INSERT INTO signs (id, word, category_id, emoji, description, tip, video_url, image_url, validated, search_text) VALUES
${rows(seed.signs.map((s) => [s.id, s.word, s.category, s.emoji, s.description, s.tip, s.videoUrl, s.imageUrl, s.validated, s.searchText]))}
ON DUPLICATE KEY UPDATE word = VALUES(word), category_id = VALUES(category_id), emoji = VALUES(emoji),
  description = VALUES(description), tip = VALUES(tip), search_text = VALUES(search_text);

INSERT INTO lessons (id, title, description, sort_order) VALUES
${rows(seed.lessons.map((l) => [l.id, l.title, l.description, l.sortOrder]))}
ON DUPLICATE KEY UPDATE title = VALUES(title), description = VALUES(description), sort_order = VALUES(sort_order);

DELETE FROM lesson_signs;
INSERT INTO lesson_signs (lesson_id, sign_id, position) VALUES
${rows(seed.lessons.flatMap((l) => l.signIds.map((signId, i) => [l.id, signId, i + 1])))};

INSERT INTO phrases (id, text, category, urgent, sort_order) VALUES
${rows(seed.phrases.map((p, i) => [p.id, p.text, p.category, p.urgent, i + 1]))}
ON DUPLICATE KEY UPDATE text = VALUES(text), category = VALUES(category), urgent = VALUES(urgent), sort_order = VALUES(sort_order);

-- ---------------------------------------------------------------------
-- 4) CONFERÊNCIA: total de linhas por tabela
-- ---------------------------------------------------------------------
SELECT 'categories' AS tabela, COUNT(*) AS total FROM categories
UNION ALL SELECT 'signs', COUNT(*) FROM signs
UNION ALL SELECT 'lessons', COUNT(*) FROM lessons
UNION ALL SELECT 'lesson_signs', COUNT(*) FROM lesson_signs
UNION ALL SELECT 'phrases', COUNT(*) FROM phrases
UNION ALL SELECT 'users', COUNT(*) FROM users
UNION ALL SELECT 'sessions', COUNT(*) FROM sessions;

-- ---------------------------------------------------------------------
-- 5) USUÁRIO DA APLICAÇÃO (recomendado em produção)
--    Descomente, troque a senha e use este usuário na DATABASE_URL do app,
--    em vez do usuário root. Ele só pode ler e gravar dados deste banco.
-- ---------------------------------------------------------------------
-- CREATE USER IF NOT EXISTS 'sinaliza_app'@'%' IDENTIFIED BY 'TROQUE_ESTA_SENHA_FORTE';
-- GRANT SELECT, INSERT, UPDATE, DELETE ON ${DB_NAME}.* TO 'sinaliza_app'@'%';
-- FLUSH PRIVILEGES;

-- ---------------------------------------------------------------------
-- 6) CONSULTAS ÚTEIS (rode uma de cada vez, selecionando o texto)
-- ---------------------------------------------------------------------
-- Sinais de uma categoria:
--   SELECT s.word, s.description FROM signs s WHERE s.category_id = 'saude' ORDER BY s.word;
-- Sinais de uma lição, na ordem:
--   SELECT ls.position, s.word FROM lesson_signs ls JOIN signs s ON s.id = ls.sign_id
--   WHERE ls.lesson_id = 'licao-saudacoes' ORDER BY ls.position;
-- Sinais mais favoritados:
--   SELECT s.word, COUNT(*) AS favoritos FROM favorites f JOIN signs s ON s.id = f.sign_id
--   GROUP BY s.id, s.word ORDER BY favoritos DESC LIMIT 10;
-- Sinais ainda sem vídeo revisado:
--   SELECT id, word FROM signs WHERE validated = 0 OR video_url IS NULL;
-- Sugestões recebidas:
--   SELECT created_at, message, contact FROM feedback ORDER BY id DESC;
-- Contas cadastradas (a senha nunca aparece: só existe o hash no banco):
--   SELECT id, name, email, created_at, last_login_at FROM users ORDER BY created_at DESC;
-- Favoritos de uma conta:
--   SELECT u.email, s.word FROM users u JOIN favorites f ON f.user_id = u.id JOIN signs s ON s.id = f.sign_id;
-- Sessões ativas:
--   SELECT u.email, s.created_at, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.expires_at > UTC_TIMESTAMP();
`);

const out = path.join(sqlDir, 'mysql_workbench_completo.sql');
writeFileSync(out, parts.join('\n'));
console.log(`Gerado: ${out}`);
console.log(`${seed.categories.length} categorias, ${seed.signs.length} sinais, ${seed.lessons.length} lições, ${seed.phrases.length} frases.`);
