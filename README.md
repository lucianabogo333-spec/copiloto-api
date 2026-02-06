# Copiloto Pro API (MVP SaaS)

API mínima para o Electron (Copiloto Pro) ler/salvar:
- products (jsonb)
- objections (jsonb)

Regras MVP:
- 1 base por empresa (company_id)
- Todos editam (último a salvar vence)
- Se companies.status == 'blocked' → bloquear acesso

## 1) Instalar

```bash
cd api
npm i
```

## 2) Configurar .env

Copie `.env.example` para `.env` e preencha:
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY` (Settings → API)
- `JWT_SECRET`

## 3) Rodar

```bash
npm start
```

Teste:
- `GET http://localhost:3001/health`

## 4) Criar hash de senha

```bash
npm run hash -- 123456
```

Cole o hash no Supabase em `users.password_hash`.

## Rotas

- `POST /login` { email, password } → { token }
- `GET /base` (Bearer token) → { products, objections }
- `PUT /products` (Bearer token) { products:[...] }
- `PUT /objections` (Bearer token) { objections:[...] }

