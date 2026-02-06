require('dotenv').config();

const express = require('express');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { createClient } = require('@supabase/supabase-js');

const app = express();
app.use(cors({ origin: process.env.CORS_ORIGIN || '*'}));
app.use(express.json({ limit: '3mb' }));

const {
  PORT = '3001',
  JWT_SECRET,
  SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY
} = process.env;

if (!JWT_SECRET || !SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('Faltam variáveis de ambiente. Configure .env (veja .env.example)');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false }
});

function signToken(payload) {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '7d' });
}

async function assertCompanyActive(company_id) {
  const { data: company, error } = await supabase
    .from('companies')
    .select('id,status,plan')
    .eq('id', company_id)
    .single();

  if (error || !company) return { ok: false, status: 401, message: 'Empresa inválida' };
  if ((company.status || '').toLowerCase() === 'blocked') {
    return { ok: false, status: 403, message: 'Acesso suspenso' };
  }
  return { ok: true, company };
}

async function authMiddleware(req, res, next) {
  try {
    const h = req.headers.authorization || '';
    const token = h.startsWith('Bearer ') ? h.slice(7) : null;
    if (!token) return res.status(401).json({ message: 'Sem token' });

    const decoded = jwt.verify(token, JWT_SECRET);
    if (!decoded?.company_id || !decoded?.user_id) {
      return res.status(401).json({ message: 'Token inválido' });
    }

    const ck = await assertCompanyActive(decoded.company_id);
    if (!ck.ok) return res.status(ck.status).json({ message: ck.message });

    req.user = decoded;
    next();
  } catch (e) {
    return res.status(401).json({ message: 'Token inválido' });
  }
}

// Health
app.get('/health', (_, res) => res.json({ ok: true }));

// Login (MVP)
// Espera tabela users: email, password_hash, company_id
app.post('/login', async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ message: 'Email e senha obrigatórios' });

  const { data: user, error } = await supabase
    .from('users')
    .select('id,email,password_hash,company_id')
    .eq('email', email)
    .single();

  if (error || !user) return res.status(401).json({ message: 'Credenciais inválidas' });
  if (!user.password_hash || user.password_hash === 'TEMP') {
    return res.status(401).json({ message: 'Usuário sem senha configurada' });
  }

  const ok = await bcrypt.compare(password, user.password_hash);
  if (!ok) return res.status(401).json({ message: 'Credenciais inválidas' });

  const ck = await assertCompanyActive(user.company_id);
  if (!ck.ok) return res.status(ck.status).json({ message: ck.message });

  const token = signToken({ user_id: user.id, company_id: user.company_id });
  return res.json({ token, company_id: user.company_id });
});

// Base: products + objections (e opcional materials)
app.get('/base', authMiddleware, async (req, res) => {
  const company_id = req.user.company_id;

  const [p, o, m] = await Promise.all([
    supabase.from('products').select('data,updated_at').eq('company_id', company_id).single(),
    supabase.from('objections').select('data,updated_at').eq('company_id', company_id).single(),
    supabase.from('materials').select('data,updated_at').eq('company_id', company_id).single()
  ]);

  // materials pode não existir (se você não criou tabela). Então tratamos com segurança.
  const products = p?.data?.data || [];
  const objections = o?.data?.data || [];
  const materials = m?.data?.data || [];

  return res.json({
    products,
    objections,
    materials,
    meta: {
      products_updated_at: p?.data?.updated_at || null,
      objections_updated_at: o?.data?.updated_at || null,
      materials_updated_at: m?.data?.updated_at || null
    }
  });
});

// Salvar products (último salva vence)
app.put('/products', authMiddleware, async (req, res) => {
  const company_id = req.user.company_id;
  const { products } = req.body || {};
  if (!Array.isArray(products)) return res.status(400).json({ message: 'products deve ser array' });

  const { error } = await supabase
    .from('products')
    .update({ data: products, updated_at: new Date().toISOString() })
    .eq('company_id', company_id);

  if (error) return res.status(500).json({ message: 'Erro ao salvar products' });
  return res.json({ ok: true });
});

// Salvar objections (último salva vence)
app.put('/objections', authMiddleware, async (req, res) => {
  const company_id = req.user.company_id;
  const { objections } = req.body || {};
  if (!Array.isArray(objections)) return res.status(400).json({ message: 'objections deve ser array' });

  const { error } = await supabase
    .from('objections')
    .update({ data: objections, updated_at: new Date().toISOString() })
    .eq('company_id', company_id);

  if (error) return res.status(500).json({ message: 'Erro ao salvar objections' });
  return res.json({ ok: true });
});

// Salvar materials (opcional)
app.put('/materials', authMiddleware, async (req, res) => {
  const company_id = req.user.company_id;
  const { materials } = req.body || {};
  if (!Array.isArray(materials)) return res.status(400).json({ message: 'materials deve ser array' });

  // Se a tabela não existir, retorna ok false com mensagem clara
  const { error } = await supabase
    .from('materials')
    .update({ data: materials, updated_at: new Date().toISOString() })
    .eq('company_id', company_id);

  if (error) return res.status(500).json({ message: 'Erro ao salvar materials' });
  return res.json({ ok: true });
});

app.listen(parseInt(PORT, 10), () => {
  console.log(`Copiloto Pro API rodando na porta ${PORT}`);
});
