-- =====================================================================
-- Sinaliza - banco de dados MySQL (script completo para o MySQL Workbench)
-- Gerado por: npm run export-sql  (não edite à mão; mude seed.json e gere de novo)
--
-- Como usar no MySQL Workbench:
--   1. Conecte-se ao seu servidor (Database > Connect to Database).
--   2. File > Open SQL Script... e escolha este arquivo.
--   3. Clique no raio (Execute) para rodar tudo.
--   4. Atualize o painel "Schemas" (ícone de setas) e abra o banco "sinaliza".
--
-- O script pode ser executado mais de uma vez sem duplicar dados.
-- Requer MySQL 8.0+ ou MariaDB 10.5+.
-- =====================================================================

SET NAMES utf8mb4;

CREATE DATABASE IF NOT EXISTS sinaliza
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;
USE sinaliza;

-- ---------------------------------------------------------------------
-- 1) TABELAS
-- ---------------------------------------------------------------------
-- Idempotente: pode ser executado mais de uma vez.
-- utf8mb4_unicode_ci ignora acentos e maiúsculas nas comparações.

CREATE TABLE IF NOT EXISTS categories (
  id          VARCHAR(40)  NOT NULL,
  name        VARCHAR(80)  NOT NULL,
  icon        VARCHAR(16)  NULL,
  sort_order  INT          NOT NULL DEFAULT 0,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS signs (
  id           VARCHAR(60)  NOT NULL,
  word         VARCHAR(120) NOT NULL,
  category_id  VARCHAR(40)  NOT NULL,
  emoji        VARCHAR(16)  NULL,
  description  TEXT         NOT NULL,
  tip          TEXT         NULL,
  video_url    VARCHAR(500) NULL,
  image_url    VARCHAR(500) NULL,
  validated    TINYINT(1)   NOT NULL DEFAULT 0,
  search_text  TEXT         NOT NULL,
  created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_signs_category (category_id),
  KEY idx_signs_word (word),
  CONSTRAINT fk_signs_category FOREIGN KEY (category_id) REFERENCES categories (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS lessons (
  id          VARCHAR(60)  NOT NULL,
  title       VARCHAR(120) NOT NULL,
  description TEXT         NULL,
  sort_order  INT          NOT NULL DEFAULT 0,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS lesson_signs (
  lesson_id VARCHAR(60) NOT NULL,
  sign_id   VARCHAR(60) NOT NULL,
  position  INT         NOT NULL DEFAULT 0,
  PRIMARY KEY (lesson_id, sign_id),
  CONSTRAINT fk_ls_lesson FOREIGN KEY (lesson_id) REFERENCES lessons (id) ON DELETE CASCADE,
  CONSTRAINT fk_ls_sign   FOREIGN KEY (sign_id)   REFERENCES signs (id)   ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS phrases (
  id          VARCHAR(60)  NOT NULL,
  text        VARCHAR(300) NOT NULL,
  category    VARCHAR(40)  NOT NULL,
  urgent      TINYINT(1)   NOT NULL DEFAULT 0,
  sort_order  INT          NOT NULL DEFAULT 0,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- user_id é um identificador anônimo gerado no aparelho (UUID).
-- Para contas reais, troque por um id de usuário autenticado.
CREATE TABLE IF NOT EXISTS favorites (
  user_id    VARCHAR(64) NOT NULL,
  sign_id    VARCHAR(60) NOT NULL,
  created_at TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, sign_id),
  CONSTRAINT fk_fav_sign FOREIGN KEY (sign_id) REFERENCES signs (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS attempts (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id    VARCHAR(64)  NOT NULL,
  lesson_id  VARCHAR(60)  NOT NULL,
  score      INT          NOT NULL,
  total      INT          NOT NULL,
  created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_attempts_user (user_id, id),
  CONSTRAINT fk_att_lesson FOREIGN KEY (lesson_id) REFERENCES lessons (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS feedback (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id    VARCHAR(64)  NULL,
  message    TEXT         NOT NULL,
  contact    VARCHAR(200) NULL,
  created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Contas (opcionais). O app funciona sem conta; quem cria uma passa a ter
-- favoritos e pontuações ligados ao id da conta (favorites.user_id = users.id).
-- A senha nunca é guardada: só o hash scrypt gerado pelo servidor.
CREATE TABLE IF NOT EXISTS users (
  id            CHAR(36)     NOT NULL,
  name          VARCHAR(100) NOT NULL,
  email         VARCHAR(254) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_login_at DATETIME     NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Sessões de login. Guarda só o hash (SHA-256) do token; o token em si fica no aparelho.
CREATE TABLE IF NOT EXISTS sessions (
  token_hash CHAR(64)  NOT NULL,
  user_id    CHAR(36)  NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at DATETIME  NOT NULL,
  PRIMARY KEY (token_hash),
  KEY idx_sessions_user (user_id),
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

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
  ('saudacoes', 'Saudações', '👋', 1),
  ('basico', 'Básico', '💬', 2),
  ('saude', 'Saúde e emergência', '🚑', 3),
  ('casa', 'Casa e família', '🏠', 4),
  ('alimentos', 'Comida e bebida', '🍽️', 5)
ON DUPLICATE KEY UPDATE name = VALUES(name), icon = VALUES(icon), sort_order = VALUES(sort_order);

INSERT INTO signs (id, word, category_id, emoji, description, tip, video_url, image_url, validated, search_text) VALUES
  ('oi', 'Oi / Olá', 'saudacoes', '👋', 'Mão aberta perto da lateral da cabeça, com um pequeno aceno para fora.', 'Acompanhe com expressão facial amigável e contato visual.', NULL, NULL, 0, 'oi / ola mao aberta perto da lateral da cabeca, com um pequeno aceno para fora. saudacoes'),
  ('bom-dia', 'Bom dia', 'saudacoes', '🌅', 'Sinal composto: BOM seguido de DIA.', 'Em Libras, a expressão facial faz parte do sinal.', NULL, NULL, 0, 'bom dia sinal composto: bom seguido de dia. saudacoes'),
  ('boa-tarde', 'Boa tarde', 'saudacoes', '🌇', 'Sinal composto: BOM seguido de TARDE.', 'Mantenha o mesmo ritmo e expressão do cumprimento anterior.', NULL, NULL, 0, 'boa tarde sinal composto: bom seguido de tarde. saudacoes'),
  ('boa-noite', 'Boa noite', 'saudacoes', '🌙', 'Sinal composto: BOM seguido de NOITE.', 'Serve para cumprimentar e para se despedir à noite.', NULL, NULL, 0, 'boa noite sinal composto: bom seguido de noite. saudacoes'),
  ('tchau', 'Tchau', 'saudacoes', '🙋', 'Mão aberta com movimento de aceno de despedida.', 'O aceno é visível de longe, bom para chamar atenção.', NULL, NULL, 0, 'tchau mao aberta com movimento de aceno de despedida. saudacoes'),
  ('obrigado', 'Obrigado(a)', 'basico', '🙏', 'Mão aberta toca perto do queixo e se afasta para frente.', 'O mesmo sinal vale para obrigado e obrigada.', NULL, NULL, 0, 'obrigado(a) mao aberta toca perto do queixo e se afasta para frente. basico'),
  ('por-favor', 'Por favor', 'basico', '🤲', 'Mão aberta sobre o peito, com movimento circular.', 'Use expressão gentil, ela muda o tom do pedido.', NULL, NULL, 0, 'por favor mao aberta sobre o peito, com movimento circular. basico'),
  ('desculpa', 'Desculpa', 'basico', '😔', 'Movimento junto ao peito que expressa pedido de desculpas.', 'Confirme a configuração de mão com um instrutor de Libras.', NULL, NULL, 0, 'desculpa movimento junto ao peito que expressa pedido de desculpas. basico'),
  ('sim', 'Sim', 'basico', '✅', 'Mão fechada balança para baixo e para cima, como um aceno de cabeça.', 'Acompanhe com um aceno de cabeça.', NULL, NULL, 0, 'sim mao fechada balanca para baixo e para cima, como um aceno de cabeca. basico'),
  ('nao', 'Não', 'basico', '❌', 'Dedo indicador balança de um lado para o outro.', 'Acompanhe com um aceno de cabeça negativo.', NULL, NULL, 0, 'nao dedo indicador balanca de um lado para o outro. basico'),
  ('amigo', 'Amigo(a)', 'basico', '🤝', 'As duas mãos se encontram à frente do corpo, indicando união.', 'Confirme a forma exata das mãos com um instrutor de Libras.', NULL, NULL, 0, 'amigo(a) as duas maos se encontram a frente do corpo, indicando uniao. basico'),
  ('onde', 'Onde?', 'basico', '❓', 'Sinal de pergunta feito com a mão, acompanhado de expressão interrogativa.', 'Perguntas em Libras usam sobrancelhas franzidas e cabeça levemente inclinada.', NULL, NULL, 0, 'onde? sinal de pergunta feito com a mao, acompanhado de expressao interrogativa. basico'),
  ('banheiro', 'Banheiro', 'basico', '🚻', 'Sinal próprio para BANHEIRO, feito perto do corpo.', 'Adicione o vídeo do sinal validado para este item.', NULL, NULL, 0, 'banheiro sinal proprio para banheiro, feito perto do corpo. basico'),
  ('ajuda', 'Ajuda', 'saude', '🆘', 'Uma mão apoia a outra por baixo e ambas se movem para cima.', 'Em emergência, combine com expressão de urgência.', NULL, NULL, 0, 'ajuda uma mao apoia a outra por baixo e ambas se movem para cima. saude e emergencia'),
  ('medico', 'Médico(a)', 'saude', '🩺', 'Dedos tocam o pulso, lembrando a verificação do pulso.', 'Vale para médico e médica.', NULL, NULL, 0, 'medico(a) dedos tocam o pulso, lembrando a verificacao do pulso. saude e emergencia'),
  ('hospital', 'Hospital', 'saude', '🏥', 'Sinal que remete a MÉDICO e a um local de atendimento.', 'Adicione o vídeo validado para mostrar a forma correta.', NULL, NULL, 0, 'hospital sinal que remete a medico e a um local de atendimento. saude e emergencia'),
  ('emergencia', 'Emergência', 'saude', '🚨', 'Sinal rápido e enfático, com expressão de urgência.', 'No Brasil: SAMU 192, Bombeiros 193, Polícia 190.', NULL, NULL, 0, 'emergencia sinal rapido e enfatico, com expressao de urgencia. saude e emergencia'),
  ('dor', 'Dor', 'saude', '🤕', 'Dedos indicadores se movem em direções opostas perto do local da dor.', 'Aponte o local do corpo onde dói.', NULL, NULL, 0, 'dor dedos indicadores se movem em direcoes opostas perto do local da dor. saude e emergencia'),
  ('casa', 'Casa', 'casa', '🏠', 'As duas mãos formam o telhado de uma casa.', 'O desenho do telhado ajuda a memorizar o sinal.', NULL, NULL, 0, 'casa as duas maos formam o telhado de uma casa. casa e familia'),
  ('familia', 'Família', 'casa', '👨‍👩‍👧', 'Mãos desenham um círculo à frente do corpo, indicando um grupo unido.', 'Confirme a configuração de mão com um instrutor de Libras.', NULL, NULL, 0, 'familia maos desenham um circulo a frente do corpo, indicando um grupo unido. casa e familia'),
  ('bebe', 'Bebê', 'casa', '👶', 'Os braços embalam um bebê imaginário.', 'Sinal icônico: imita o gesto de embalar.', NULL, NULL, 0, 'bebe os bracos embalam um bebe imaginario. casa e familia'),
  ('agua', 'Água', 'alimentos', '💧', 'Movimento junto à boca que remete a água.', 'Confirme a configuração de mão com um instrutor de Libras.', NULL, NULL, 0, 'agua movimento junto a boca que remete a agua. comida e bebida'),
  ('comer', 'Comer', 'alimentos', '🍽️', 'Dedos juntos são levados à boca repetidamente.', 'Também pode significar comida, dependendo do contexto.', NULL, NULL, 0, 'comer dedos juntos sao levados a boca repetidamente. comida e bebida'),
  ('beber', 'Beber', 'alimentos', '🥤', 'A mão em formato de copo é levada à boca e inclina como se bebesse.', 'Sinal icônico: imita o gesto de beber.', NULL, NULL, 0, 'beber a mao em formato de copo e levada a boca e inclina como se bebesse. comida e bebida'),
  ('cafe', 'Café', 'alimentos', '☕', 'Uma mão fechada gira ao lado da outra, como moer café.', 'O movimento imita um moedor manual.', NULL, NULL, 0, 'cafe uma mao fechada gira ao lado da outra, como moer cafe. comida e bebida')
ON DUPLICATE KEY UPDATE word = VALUES(word), category_id = VALUES(category_id), emoji = VALUES(emoji),
  description = VALUES(description), tip = VALUES(tip), search_text = VALUES(search_text);

INSERT INTO lessons (id, title, description, sort_order) VALUES
  ('licao-saudacoes', 'Saudações', 'Cumprimentos para começar e encerrar uma conversa.', 1),
  ('licao-basico', 'Educação e respostas', 'Agradecer, pedir desculpas e responder sim ou não.', 2),
  ('licao-saude', 'Saúde e emergência', 'Sinais para pedir ajuda e falar de saúde.', 3),
  ('licao-casa', 'Casa e família', 'Pessoas e lugares do dia a dia.', 4),
  ('licao-alimentos', 'Comida e bebida', 'Pedir e falar sobre alimentos e bebidas.', 5)
ON DUPLICATE KEY UPDATE title = VALUES(title), description = VALUES(description), sort_order = VALUES(sort_order);

DELETE FROM lesson_signs;
INSERT INTO lesson_signs (lesson_id, sign_id, position) VALUES
  ('licao-saudacoes', 'oi', 1),
  ('licao-saudacoes', 'bom-dia', 2),
  ('licao-saudacoes', 'boa-tarde', 3),
  ('licao-saudacoes', 'boa-noite', 4),
  ('licao-saudacoes', 'tchau', 5),
  ('licao-basico', 'obrigado', 1),
  ('licao-basico', 'por-favor', 2),
  ('licao-basico', 'desculpa', 3),
  ('licao-basico', 'sim', 4),
  ('licao-basico', 'nao', 5),
  ('licao-saude', 'ajuda', 1),
  ('licao-saude', 'medico', 2),
  ('licao-saude', 'hospital', 3),
  ('licao-saude', 'emergencia', 4),
  ('licao-saude', 'dor', 5),
  ('licao-casa', 'casa', 1),
  ('licao-casa', 'familia', 2),
  ('licao-casa', 'bebe', 3),
  ('licao-casa', 'amigo', 4),
  ('licao-alimentos', 'agua', 1),
  ('licao-alimentos', 'comer', 2),
  ('licao-alimentos', 'beber', 3),
  ('licao-alimentos', 'cafe', 4);

INSERT INTO phrases (id, text, category, urgent, sort_order) VALUES
  ('f-ola', 'Olá! Tudo bem?', 'frequentes', 0, 1),
  ('f-bomdia', 'Bom dia! Boa tarde! Boa noite!', 'frequentes', 0, 2),
  ('f-nome', 'Meu nome é…', 'frequentes', 0, 3),
  ('f-prazer', 'Prazer em conhecer!', 'frequentes', 0, 4),
  ('f-licenca', 'Com licença.', 'frequentes', 0, 5),
  ('f-desculpa', 'Desculpa.', 'frequentes', 0, 6),
  ('f-repetir', 'Pode repetir, por favor?', 'frequentes', 0, 7),
  ('f-devagar', 'Mais devagar, por favor.', 'frequentes', 0, 8),
  ('f-entendi', 'Entendi.', 'frequentes', 0, 9),
  ('f-nao-entendi', 'Não entendi.', 'frequentes', 0, 10),
  ('f-espera', 'Espera um pouco.', 'frequentes', 0, 11),
  ('f-onde', 'Fica onde? É perto?', 'frequentes', 0, 12),
  ('f-custa', 'Quanto custa?', 'frequentes', 0, 13),
  ('f-ajuda', 'Preciso de ajuda.', 'frequentes', 1, 14),
  ('f-tchau', 'Tchau! Até mais!', 'frequentes', 0, 15),
  ('p-surdo', 'Sou surdo(a). Por favor, escreva ou digite no celular para conversarmos.', 'essencial', 0, 16),
  ('p-devagar', 'Fale devagar e de frente para mim, por favor.', 'essencial', 0, 17),
  ('p-interprete', 'Preciso de um intérprete de Libras.', 'essencial', 0, 18),
  ('p-escrever', 'Você pode escrever, por favor?', 'essencial', 0, 19),
  ('p-repetir', 'Não entendi. Pode repetir por escrito?', 'essencial', 0, 20),
  ('p-obrigado', 'Muito obrigado(a)!', 'essencial', 0, 21),
  ('p-medico', 'Preciso de atendimento médico.', 'saude', 1, 22),
  ('p-ambulancia', 'Chame uma ambulância, por favor.', 'saude', 1, 23),
  ('p-dor', 'Estou com dor. Preciso de ajuda.', 'saude', 1, 24),
  ('p-alergia', 'Tenho alergia. Preciso avisar a equipe de saúde.', 'saude', 0, 25),
  ('p-banheiro', 'Onde fica o banheiro?', 'cotidiano', 0, 26),
  ('p-preco', 'Quanto custa? Pode digitar o valor?', 'cotidiano', 0, 27),
  ('p-ajuda', 'Pode me ajudar, por favor?', 'cotidiano', 0, 28),
  ('p-saida', 'Onde fica a saída?', 'cotidiano', 0, 29)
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
-- GRANT SELECT, INSERT, UPDATE, DELETE ON sinaliza.* TO 'sinaliza_app'@'%';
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
