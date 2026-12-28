# Lar & Conta — Gestão Financeira Familiar (100% Gratuito)

Aplicativo web personalizado para acompanhamento financeiro do casal e da família, **sem mensalidade** e **sem precisar de assinatura paga do Google**.

## O que está incluído
- **Entradas e Saídas:** cadastro rápido com busca, filtros por pessoa, tipo, categoria e forma de pagamento, e navegação mês a mês.
- **Contas Fixas vs. Variáveis:** controle de pago/pendente e botão para copiar as contas fixas do mês anterior com 1 clique.
- **Cartões de Crédito e Parcelas:** cadastro de cartões (incluindo atalho para **Itaú** e **Bradesco**), cálculo de fatura e limite comprometido, e geração automática das parcelas (`1/6 ... 6/6`) nos meses futuros.
- **Importar Fatura / Extrato (`.csv` e `.ofx`):** compatível com **Itaú**, **Bradesco** e **Mercado Pago (Pix / Conta)**, com detecção de parcelas, sugestão automática de categoria e aviso de duplicados.
- **Captura Automática no Android (MacroDroid + Supabase grátis):** lê notificações do Itaú, Bradesco e Mercado Pago e envia para uma caixa de entrada no app (revisar e importar com 1 toque).
- **Reserva de Emergência e Metas:** cálculo automático da reserva recomendada (`N × contas fixas`), metas com prazo, aportes/resgates com registro de quem contribuiu e previsão em meses.
- **Contribuição do Casal:** modo **Proporcional à renda**, **50% / 50%**, **Personalizado** ou **Caixa Único**, com cálculo do acerto justo do mês.
- **Privacidade e Backup:** botão de ocultar valores, tema claro/escuro, exportação para **CSV (Excel)** e backup/restauração em **JSON**.
- **PWA (instala no celular):** pode ser adicionado à tela inicial do Android e iPhone como aplicativo.

## Estrutura dos arquivos
- `index.html` — Estrutura do app
- `styles.css` — Visual responsivo (desktop e celular) com tema claro/escuro
- `app.js` — Lógica completa, persistência local (`localStorage`) e integração opcional com Supabase
- `manifest.json`, `sw.js`, `icon.svg` — Suporte para instalar no celular e funcionar offline
- `supabase_schema.sql` — Script opcional para sincronizar os 2 celulares em tempo real no plano gratuito do Supabase

---

## Como colocar no ar DE GRAÇA (sem gastar R$ 0,00)

### Opção mais fácil: Netlify Drop (2 minutos)
1. Acesse [app.netlify.com/drop](https://app.netlify.com/drop) e crie uma conta gratuita.
2. Arraste a pasta `financas-familia` inteira para a tela.
3. Pronto! O Netlify gera um link `https://...netlify.app` gratuito com HTTPS.

### Alternativa gratuita: GitHub Pages ou Vercel
- Suba esta pasta para um repositório no GitHub e ative **Settings → Pages** (ou importe na Vercel).

---

## Como instalar no celular (você e sua esposa)
- **Android (Chrome):** abra o link do app → toque nos 3 pontinhos → **Adicionar à tela inicial / Instalar aplicativo**.
- **iPhone (Safari):** abra o link → toque em **Compartilhar** → **Adicionar à Tela de Início**.

---

## Como sincronizar os 2 celulares em tempo real (Opcional e Grátis)
Por padrão, os dados ficam salvos gratuitamente no próprio navegador de cada dispositivo (e você pode enviar o arquivo de backup `.json` quando quiser).

Para sincronização automática entre o seu celular e o da sua esposa:
1. Crie uma conta gratuita em [supabase.com](https://supabase.com) e clique em **New project**.
2. No menu lateral, vá em **SQL Editor → New query**, cole todo o conteúdo de `supabase_schema.sql` e clique em **Run**.
3. Vá em **Project Settings → API** e copie:
   - **Project URL**
   - **anon public key**
4. No app **Lar & Conta**, abra **Ajustes e Backup**, cole a URL e a chave, invente um **Código da família** longo (ex.: `casa-silva-2026-x9k2`) e clique em **Conectar e sincronizar**.
5. No celular da sua esposa, abra o mesmo link, coloque os **mesmos 3 dados** em Ajustes e clique em **Baixar da nuvem**.

A partir daí, todo lançamento feito em um celular é sincronizado automaticamente com o outro — custo: **R$ 0,00**.
