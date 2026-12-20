# 📋 Portal do Colaborador

**Versão BETA 2.0 (Multi-base)**  
Sistema web integrado para gestão operacional de colaboradores, reunindo em um único portal os módulos de **Controle de EPI**, **Prestação de Contas (RPC)** e **Controle de Ponto**, com arquitetura **multi-base** (múltiplas unidades em uma única instância).

> ⚠️ **Status:** Projeto pessoal em fase **BETA 2.0**, em evolução contínua. Feedbacks e correções de bugs são incorporados periodicamente.

---

## 🏗️ Arquitetura

O projeto utiliza arquitetura **serverless** com front-end estático no GitHub Pages e back-end em **Google Apps Script** (4 projetos independentes), com dados distribuídos entre uma **Planilha Central** (roteamento) e **planilhas por base** no Drive.

```text
┌──────────────────────────────────────────────────────┐
│  Front-end (GitHub Pages)                            │
│  HTML5 + CSS3 + JavaScript ES6+ (Módulos)            │
│  • Login (código + senha + base)                     │
│  • Controle de EPI                                   │
│  • Prestação de Contas (RPC)                         │
│  • Controle de Ponto                                 │
└──────────────────────┬───────────────────────────────┘
                       │ fetch (JSON)
                       ▼
┌──────────────────────────────────────────────────────┐
│  Back-end (Google Apps Script — 4 Web Apps)          │
│  • Auth  • EPI  • RPC  • Ponto                       │
│  • doGet / doPost (API JSON)                         │
│  • ContentService / LockService                      │
│  • GmailApp / DriveApp / Utilities                   │
└──────────────────────┬───────────────────────────────┘
                       │ openById(base)
                       ▼
┌──────────────────────────────────────────────────────┐
│  Planilha Central                                    │
│  • Aba BASES: BASE | LINK_COLAB | LINK_EPI |         │
│               LINK_PONTO | LINK_RPC | ATIVO |        │
│               LINK_PASTA_RPC                         │
└──────────────────────┬───────────────────────────────┘
                       │
                       ▼
┌──────────────────────────────────────────────────────┐
│  Planilhas por Base                                  │
│  • COLABORADORES (código, nome, foto, status,        │
│    senhaHash, perfil, email)                         │
│  • EPI (ESTOQUE_INICIAL, MOVIMENTACOES, ESTOQUE_ATUAL)│
│  • PONTO (JORNADAS, FERIADOS, PONTO, FREELANCE)      │
│  • RPC (SERVICOS, ADIANTAMENTOS, DESPESAS,           │
│    DADOS_BANCARIOS)                                  │
│  • Pasta no Drive: comprovantes RPC                   │
└──────────────────────────────────────────────────────┘
```

### Principais características da arquitetura
- **Multi-base:** o front envia `base` (ex.: `BASE_A`) em todas as chamadas; o back resolve qual planilha usar via Planilha Central.
- **Projetos Apps Script standalone:** 4 projetos independentes (sem vínculo a planilha), cada um com seu Web App (`/exec`).
- **Planilha Central:** apenas com IDs (não guarda dados de negócio).
- **Dados de negócio:** nas planilhas de cada base, acessadas via `SpreadsheetApp.openById()`.
- **Armazenamento de comprovantes:** pasta no Drive, também resolvida por ID na Planilha Central.
- **Comunicação:** 100% via JSON (`ContentService`), sem frameworks no front.

---

## 🧩 Módulos

### 🔐 Autenticação e Login
- Login por **código funcional + senha + base** (hash SHA-256).
- **Primeiro acesso:** modal flutuante para criação de senha.
- Sessão persistida via `localStorage` com `codigo`, `nome`, `foto`, `base` e `perfil`.
- Exibição de **foto** (fallback para inicial), nome/matrícula e **badge de perfil** (ex.: `Líder`, `Inspetor`, `Colaborador`).
- **Perfil** vem da coluna `PERFIL` da planilha `COLABORADORES`, aceitando qualquer valor (não é fixo no código).

### 🦺 Controle de EPI
- Listagem de EPIs com **estoque atual**.
- EPIs sem estoque desabilitados com badge “SEM ESTOQUE”.
- Seleção múltipla com quantidade individual.
- **Modal de confirmação** antes do envio.
- **Histórico pessoal** de movimentações.
- E-mail HTML formatado com tabela; em produção vai para um destinatário fixo de **papel** (ex.: responsável de segurança) com cópia para o **Líder da base** (via `COLABORADORES`), e `replyTo` no líder.
- Atualização de estoque por fórmulas no Sheets (`QUERY`, `PROCV`, `REGEXEXTRACT`, `MÁXIMO`, `SE`).
- **Flag `MODO_TESTE`** para alternar e-mails de teste x produção.

### 💰 Prestação de Contas (RPC)
- Cadastro de **múltiplos serviços/operações** por colaborador.
- Lançamento de **adiantamentos** e **despesas**, com upload de comprovantes em Base64 para pasta do Drive (ID via Planilha Central).
- **Caixa em tempo real:** total adiantado, total de despesas, saldo acumulado (inclui saldo anterior de serviços fechados), status `DEVOLVER`/`EXTORNO`.
- **Relatório RPC paginado** com dados bancários, adiantamentos, despesas, balanço final e comprovantes em grade (4 por folha).
- **Impressão/PDF** via `html2canvas` + `jsPDF`, cores preservadas (`print-color-adjust: exact`).
- **Envio por e-mail** com PDF anexo; em produção vai para destinatários fixos de **papel** (ex.: gestor) com cópia para **diretor + Líder da base**, `replyTo` no líder.
- **Flag `MODO_TESTE`** para alternar e-mails de teste x produção.
- Compartilhamento de comprovantes com fallback: tenta `ANYONE_WITH_LINK`; se a política do domínio bloquear, tenta `DOMAIN_WITH_LINK`; se ainda bloquear, mantém o arquivo salvo sem derrubar o lançamento.

### ⏰ Controle de Ponto
- Jornada configurável **5x2** (Seg–Sex), com base diária configurável (padrão **8:24**).
- Cálculo de **H. Diária** (com ou sem intervalo de 2h), **Extras do dia** (teto 2h em dia útil; 10h em Sáb/Dom/Feriado) e **Sobra** para remanejamento ou folha de freelance.
- **Regra atual do “Não houve intervalo”:** o bruto já é o tempo real trabalhado; marcar a opção **não soma** +2h e **não desconta** — apenas impede o desconto automático do intervalo.
- **Complemento automático em dia útil:** se a jornada ficar abaixo da base, o sistema completa até a base para fins de espelho, sem gerar HE.
- **Distribuição em blocos com intervalo visual de 2h** no espelho/folha real (P1 com até 4h fixas, P2 = restante), mesmo quando o colaborador marcou “Não houve intervalo”. O intervalo aparece como “buraco” no relógio, sem alterar o total trabalhado.
- **Remanejamento multi-dia:** sobra absorvida em dias úteis (até 2h/dia); validação de período do cartão (26→25), bloqueios de duplicidade e de destino.
- **Folha de Ponto Freelance** com formato `XXhr:YYmm` e prefixo do dia quando aplicável.
- **Cartão Ponto** em HTML/CSS para impressão, com cabeçalho dinâmico: `FUNCIONÁRIO: Nome — FUNÇÃO: <perfil>`.
- Registro de **Serviço / Navio** em cada lançamento.
- **Prévia de HE no modal** alinhada ao back (não soma +2h quando “Não houve intervalo” está marcado).

---

## 🛠️ Tecnologias

| Camada | Tecnologias |
|---|---|
| **Front-end** | HTML5, CSS3 (Flexbox, Grid, `print-color-adjust`), JavaScript ES6+ (Módulos), `localStorage` |
| **Back-end** | Google Apps Script (`doGet`, `doPost`, `ContentService`, `LockService`, `GmailApp`, `DriveApp`, `Utilities`) |
| **Banco de Dados** | Google Sheets (fórmulas `QUERY`, `PROCV`, `REGEXEXTRACT`, `MÁXIMO`, `SE`, `SOMARPRODUTO`) |
| **Roteamento multi-base** | Planilha Central + `SpreadsheetApp.openById` |
| **Geração de PDF** | `html2canvas` + `jsPDF` |
| **Hospedagem** | GitHub Pages |
| **Versionamento** | Git (Conventional Commits) |

---

## 📂 Estrutura do Repositório (Front-end)

```text
Portal-Colaborador/
├── index.html                     # Login (base + código + senha) + menu de módulos
├── src/
│   ├── html/
│   │   ├── epi.html
│   │   ├── rpc.html
│   │   ├── rpc-relatorio.html
│   │   ├── ponto.html
│   │   ├── ponto-espelho.html
│   │   └── ponto-freelance.html
│   ├── css/
│   │   ├── global.css             # inclui .badge-perfil
│   │   ├── index.css
│   │   ├── epi.css
│   │   ├── rpc.css
│   │   ├── rpc-relatorio.css
│   │   ├── ponto.css
│   │   ├── ponto-espelho.css
│   │   └── ponto-freelance.css
│   ├── js/
│   │   ├── config.js              # URLs /exec dos 4 Web Apps
│   │   ├── auth.js                # login/criarSenha/validar com base
│   │   ├── ui.js                  # renderizarPerfil com badge
│   │   ├── index.js
│   │   ├── epi.js
│   │   ├── rpc.js
│   │   ├── rpc-relatorio.js
│   │   ├── ponto.js
│   │   ├── ponto-espelho.js
│   │   └── ponto-freelance.js
│   └── assets/
│       ├── img/
│       └── favicon/
└── README.md
```

> Os scripts do **Back-end (Apps Script)** ficam como **projetos standalone** (fora do repositório público), garantindo privacidade do código e dos dados.

---

## 🚀 Como Implantar

### 1. Front-end (GitHub Pages)
1. Clone este repositório.
2. Atualize `src/js/config.js` com as URLs `/exec` dos 4 Web Apps (Auth, EPI, RPC, Ponto).
3. Ative o **GitHub Pages** na branch `main` (pasta raiz).
4. Acesse a URL gerada.

### 2. Planilha Central
1. Crie uma planilha com a aba `BASES`.
2. Cabeçalho (linha 1): `BASE | LINK_COLAB | LINK_EPI | LINK_PONTO | LINK_RPC | ATIVO | LINK_PASTA_RPC`.
3. Preencha os IDs (não a URL inteira) das planilhas de cada base e o ID da pasta de comprovantes RPC.

### 3. Planilhas por base
Para cada base, crie 4 planilhas com as abas esperadas:
- **COLABORADORES:** `codigo, nome, foto, status, senhaHash, perfil, email`.
- **EPI:** `ESTOQUE_INICIAL`, `MOVIMENTACOES`, `ESTOQUE_ATUAL`.
- **PONTO:** `JORNADAS`, `FERIADOS`, `PONTO`, `FREELANCE`.
- **RPC:** `SERVICOS`, `ADIANTAMENTOS`, `DESPESAS`, `DADOS_BANCARIOS`.
4. Crie a pasta de comprovantes RPC no Drive e compartilhe com a conta que executa o script como **Editora**.

### 4. Back-end (4 projetos Apps Script standalone)
Para cada módulo (Auth, EPI, RPC, Ponto):
1. Em `script.google.com`, crie um projeto **standalone** (sem vínculo a planilha).
2. Cole o `.gs` correspondente (já inclui `resolverIdPlanilha` e `ID_PLANILHA_CENTRAL`).
3. Ajuste `ID_PLANILHA_CENTRAL` se necessário.
4. Publique como **App da Web** (`Executar como: Eu`; `Quem pode acessar: Qualquer pessoa`).
5. Copie a URL `/exec` e insira no `config.js` do front.

> ⚠️ **Autorização:** na primeira execução, autorize Gmail e Drive para envio de e-mails e upload de comprovantes.
> ⚠️ **Acesso às planilhas:** a conta que executa o script precisa ser **Editora** das planilhas e pastas usadas.

---

## 🔒 Segurança e Privacidade

- **Planilhas privadas:** dados sensíveis ficam apenas nas planilhas de cada base; o front só recebe JSON filtrado por base.
- **Planilha Central privada:** apenas IDs, sem dados de negócio.
- **Backend autenticado:** scripts rodam com a conta do proprietário (`Executar como: Eu`).
- **Senha com hash SHA-256:** nunca armazenada em texto puro.
- **Validação dupla:** código e base validados no front e no back-end.
- **Sessão local:** `localStorage` guarda código, nome, foto, base e perfil — sem senha nem token sensível.
- **Comprovantes:** salvos em pasta do Drive; compartilhamento com fallback (`ANYONE_WITH_LINK` → `DOMAIN_WITH_LINK` → sem compartilhamento, sem quebrar o lançamento).
- **E-mails:** em produção, destinatários fixos por papel + líder da base (lido de `COLABORADORES`), com `replyTo` no líder.

---

## 🧪 Status do Projeto (BETA 2.0)

| Módulo | Status |
|---|---|
| Autenticação / Login (multi-base) | ✅ Implementado |
| Perfil + badge no cabeçalho | ✅ Implementado |
| Controle de EPI | ✅ Implementado |
| Prestação de Contas (RPC) | ✅ Implementado |
| Controle de Ponto (regras de HE + espelho) | ✅ Implementado |
| Relatórios / PDF | ✅ Implementado |
| Envio por e-mail (com MODO_TESTE) | ✅ Implementado |
| Comprovantes no Drive | ✅ Implementado |
| Testes com colaboradores | 🔄 Em andamento |

**Roadmap:**
- Ajustes de UX com base no feedback dos colaboradores.
- Correção de bugs reportados durante o BETA.
- Unificação visual dos módulos no menu principal.
- Backup automático da Planilha Central (trigger diário).
- Reforço de segurança no back-end (token de sessão assinado).
- Possível migração para PWA (ícone na tela inicial).

---

## 👨‍💻 Autor

**Bruno Teixeira**  
Desenvolvedor Full-Stack (Front-end + Google Apps Script)  
- GitHub: [github.com/brunotxrs](https://github.com/brunotxrs)

---

## 📄 Licença

&copy; 2026 **Portal do Colaborador**.  
Desenvolvido por **Bruno Teixeira**. Todos os direitos reservados.
