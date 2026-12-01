// Testa a conexão com o banco configurado no .env (ou nas variáveis do ambiente).
// Uso: npm run check-db
import 'dotenv/config';
import { createRepository } from '../src/db/index.js';

const provider = (process.env.DB_PROVIDER || 'memory').toLowerCase();
console.log(`Provedor configurado: ${provider}`);
if (provider === 'memory') {
  console.log('Atenção: "memory" não usa banco de dados. Os dados somem quando o servidor reinicia.');
  console.log('Defina DB_PROVIDER=mysql ou DB_PROVIDER=supabase para usar um banco de verdade.');
  process.exit(0);
}

try {
  const repo = await createRepository();
  if (repo.config?.host) console.log(`Servidor: ${repo.config.host}:${repo.config.port} / banco: ${repo.config.database}`);
  await repo.ping();
  console.log('Conexão: OK');

  const [categories, signs, lessons, phrases] = await Promise.all([
    repo.listCategories(),
    repo.listSigns({ limit: 500 }),
    repo.listLessons(),
    repo.listPhrases()
  ]);
  console.log(`Dados: ${categories.length} categorias, ${signs.length} sinais, ${lessons.length} lições, ${phrases.length} frases`);
  try {
    await repo.getUserById('00000000-0000-0000-0000-000000000000');
    await repo.getSessionUser('0'.repeat(64));
    console.log('Contas: tabelas users e sessions OK');
  } catch (err) {
    console.log(`Contas: tabelas users/sessions não encontradas (${err.message}). Rode de novo o script SQL.`);
  }
  if (signs.length === 0) console.log('O banco está vazio. Rode o script SQL no Workbench ou "npm run seed".');
  process.exit(0);
} catch (err) {
  console.error('Falha na conexão:', err.message);
  console.error('Confira host, usuário, senha, nome do banco e se o servidor aceita conexões de fora (firewall).');
  process.exit(1);
}
