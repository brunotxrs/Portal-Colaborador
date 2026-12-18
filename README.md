# 📋 Portal do Colaborador

**Versão BETA 1.0**  
Sistema web integrado para gestão operacional de colaboradores, reunindo em um único portal os módulos de **Controle de EPI**, **Prestação de Contas (RPC)** e **Controle de Ponto**.

> ⚠️ **Status:** Projeto em fase **BETA 1.0**, em uso assistido por colaboradores. Feedbacks e correções de bugs serão incorporados continuamente.

---

## 🏗️ Arquitetura

O projeto utiliza uma arquitetura **serverless** com front-end estático e back-end em Google Apps Script:

```text
┌──────────────────────────────────────────────┐
│  Front-end (GitHub Pages)                    │
│  HTML5 + CSS3 + JavaScript ES6+ (Módulos)    │
│  • Login                                     │
│  • Controle de EPI                           │
│  • Prestação de Contas (RPC)                 │
│  • Controle de Ponto                         │
└──────────────────────┬───────────────────────┘
                       │ fetch (JSON)
                       ▼
┌──────────────────────────────────────────────┐
│  Back-end (Google Apps Script)               │
│  • doGet / doPost (API JSON)                 │
│  • ContentService                            │
│  • LockService                               │
│  • GmailApp                                  │
│  • DriveApp                                  │
│  • Utilities (datas, Base64, PDF)            │
└──────────────────────┬───────────────────────┘
                       │
                       ▼
┌──────────────────────────────────────────────┐
│  Banco de Dados (Google Sheets)              │
│  • Planilha de Colaboradores (Auth)          │
│  • Planilha de EPI                           │
│  • Planilha de RPC                           │
│  • Planilha de Ponto                         │
└──────────────────────────────────────────────┘
```

- **Front-end:** hospedado no GitHub Pages, responsivo, com ES Modules para organização do código.
- **Back-end:** múltiplos projetos Apps Script, cada um vinculado à sua planilha específica, expostos como Web Apps (`/exec`).
- **Armazenamento de comprovantes:** Google Drive (pasta `Comprovantes_RPC`).
- **Comunicação:** 100% via JSON (`ContentService`), sem dependência de frameworks front-end.

---

## 🧩 Módulos

### 🔐 Autenticação e Login
- Validação de colaborador por **código funcional** + **senha** (hash SHA-256).
- **Primeiro acesso:** se a senha ainda não foi cadastrada, o sistema abre um modal flutuante para criação de senha.
- Sessão persistida via `localStorage`.
- Exibição de **foto do colaborador** (com fallback para inicial) e nome/matrícula no cabeçalho de todos os módulos.

### 🦺 Controle de EPI
- Listagem de EPIs com **estoque atual** vindo da planilha.
- EPIs sem estoque são **desabilitados** com badge “SEM ESTOQUE”.
- Seleção múltipla com quantidade individual.
- **Modal de confirmação** antes do envio.
- **Histórico pessoal** de movimentações.
- E-mail HTML com tabela formatada, enviado automaticamente ao fechar a movimentação.
- Atualização de estoque controlada por **fórmulas no Google Sheets** (`QUERY`, `PROCV`, `REGEXEXTRACT`, `MÁXIMO`, `SE`).

### 💰 Prestação de Contas (RPC)
- Cadastro de **múltiplos serviços/operações** por colaborador (ex.: `MV LIPSI`, `MV TELLUS`).
- Lançamento de **adiantamentos** (cobertura) e **despesas**, com upload de **comprovantes em Base64** para o Drive.
- **Caixa em tempo real:** total adiantado, total de despesas, saldo e status (`DEVOLVER` ou `EXTORNO`).
- **Relatório RPC paginado** fiel ao layout da empresa:
  - Página 1: dados bancários, adiantamentos, despesas locais, balanço final.
  - Páginas de comprovantes: grade fixa **flex + wrap** (4 por folha, com paginação automática).
- **Impressão/PDF** via `html2canvas` + `jsPDF`, com cores preservadas (`print-color-adjust: exact`).
- **Envio por e-mail** com PDF anexo e texto dinâmico:
  - Saudação por horário (Bom dia / Boa tarde / Boa noite).
  - Parágrafo de saldo adaptado para devolução, reembolso ou zerado, com o nome do colaborador logado.

### ⏰ Controle de Ponto
- Jornada configurável **5x2** (Seg–Sex), com base diária de **8:24** (até nov/2027; depois 8:00).
- Cálculo de:
  - **H. Diária** (com ou sem intervalo de 2h).
  - **Extras do dia** (teto de 2h em dia útil; 10h em Sáb/Dom/Feriado).
  - **Sobra** para remanejamento ou folha de freelance.
- **Checkbox “Não houve intervalo”** para somar +2h ao total.
- **Remanejamento multi-dia:** o colaborador escolhe dias úteis para absorver a sobra (até 2h por dia).
- **Folha de Ponto Freelance** com lançamentos no formato `XXhr:YYmm` e prefixo do dia quando aplicável.
- **Cartão Ponto** em HTML/CSS para impressão, com paginação automática e suporte a turnos que atravessam dias.
- Registro de **Serviço / Navio** em cada lançamento.

---

## 🛠️ Tecnologias

| Camada | Tecnologias |
|---|---|
| **Front-end** | HTML5, CSS3 (Flexbox, Grid, `print-color-adjust`), JavaScript ES6+ (Módulos), `localStorage` |
| **Back-end** | Google Apps Script (`doGet`, `doPost`, `ContentService`, `LockService`, `GmailApp`, `DriveApp`, `Utilities`) |
| **Banco de Dados** | Google Sheets (fórmulas `QUERY`, `PROCV`, `REGEXEXTRACT`, `MÁXIMO`, `SE`, `SOMARPRODUTO`) |
| **Geração de PDF** | `html2canvas` + `jsPDF` |
| **Hospedagem** | GitHub Pages |
| **Versionamento** | Git (Conventional Commits) |

---

## 📂 Estrutura do Repositório (Front-end)

```text
Portal-Colaborador/
├── index.html                     # Login + menu de módulos
├── src/
│   ├── html/
│   │   ├── epi.html
│   │   ├── rpc.html
│   │   ├── rpc-relatorio.html
│   │   ├── ponto.html
│   │   ├── ponto-espelho.html
│   │   └── ponto-freelance.html
│   ├── css/
│   │   ├── global.css
│   │   ├── index.css
│   │   ├── epi.css
│   │   ├── rpc.css
│   │   ├── rpc-relatorio.css
│   │   ├── ponto.css
│   │   ├── ponto-espelho.css
│   │   └── ponto-freelance.css
│   ├── js/
│   │   ├── config.js
│   │   ├── auth.js
│   │   ├── ui.js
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

> Os scripts do **Back-end (Apps Script)** ficam vinculados às respectivas planilhas no Google Drive, fora do repositório público, garantindo a privacidade dos dados.

---

## 🚀 Como Implantar

### 1. Front-end (GitHub Pages)
1. Clone este repositório.
2. Atualize `src/js/config.js` com as URLs `/exec` dos Web Apps (Auth, EPI, RPC, Ponto).
3. Ative o **GitHub Pages** na branch `main` (pasta raiz).
4. Acesse a URL gerada.

### 2. Back-end (Google Apps Script)
Para cada módulo (Auth, EPI, RPC, Ponto):
1. Crie a planilha com as abas correspondentes.
2. Abra **Extensões > Apps Script** e cole o `Code.gs` do módulo.
3. Publique como **App da Web** (`Executar como: Eu`; `Quem pode acessar: Qualquer pessoa`).
4. Copie a URL `/exec` e insira no `config.js` do front-end.

> ⚠️ **Autorização:** na primeira execução, autorize o acesso ao Gmail e ao Drive para permitir envio de e-mails e upload de comprovantes.

---

## 🔒 Segurança e Privacidade

- **Planilhas privadas:** os dados sensíveis permanecem no Google Drive do desenvolvedor, sem exposição no front-end.
- **Backend autenticado:** os scripts rodam com a conta do proprietário (`Executar como: Eu`), enquanto o front-end apenas consome respostas JSON.
- **Senha com hash SHA-256:** as senhas nunca são armazenadas em texto puro.
- **Validação dupla:** a matrícula é validada tanto no front quanto no back-end.
- **Sessão local:** o `localStorage` armazena apenas código, nome e foto do colaborador autenticado.
- **Comprovantes:** salvos no Drive com permissão de visualização por link, mas sem exposição de listagem pública.

---

## 🧪 Status do Projeto (BETA 1.0)

| Módulo | Status |
|---|---|
| Autenticação / Login | ✅ Implementado |
| Controle de EPI | ✅ Implementado |
| Prestação de Contas (RPC) | ✅ Implementado |
| Controle de Ponto | ✅ Implementado |
| Relatórios / PDF | ✅ Implementado |
| Envio por e-mail | ✅ Implementado |
| Testes com colaboradores | 🔄 Em andamento |

**Próximos passos (roadmap):**
- Ajustes de UX com base no feedback dos colaboradores.
- Correção de bugs reportados durante o BETA.
- Unificação visual dos módulos no menu principal.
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