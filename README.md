# 📋 Portal do Colaborador

**Versão BETA 3.0 (Multi-base)**
Sistema web de gestão operacional que reúne, em um único portal, **Autenticação**, **Administração do líder**, **Controle de EPI**, **Prestação de Contas (RPC)**, **Controle de Ponto** e **Daily Update** (report diário de navios), com arquitetura **multi-base**: várias unidades (ex.: `BASE-01`, `BASE-02`, `BASE-03`) em uma única instância, cada uma administrada pelo seu líder.

> ⚠️ **Status:** projeto em fase **BETA 3.0**, em evolução contínua e já em uso operacional. Feedbacks e correções são incorporados periodicamente.

O front-end é estático (HTML/CSS/JavaScript) e consome a **Portal Colaborador API** (Node.js + PostgreSQL), em repositório separado. A versão anterior, baseada em Google Apps Script e planilhas por base, foi substituída pela API: identidade, base e perfil são conferidos no servidor, e base nova não exige planilha nem pasta no Drive.

- 🌐 **API hospedada:** https://portal-colaborador-api-k3ic.onrender.com (`GET /health`)
- 🗄️ **Repositório da API:** https://github.com/brunotxrs/Portal-Colaborador-API

---

## 🏗️ Arquitetura

```text
┌──────────────────────────────────────────────────────┐
│  Front-end (GitHub Pages)                            │
│  HTML5 + CSS3 + JavaScript ES6+ (módulos)            │
│  • Login / primeiro acesso                           │
│  • Administração do líder • EPI • RPC • Ponto        │
│  • Daily Update (somente líder) • Master             │
└──────────────────────┬───────────────────────────────┘
                       │ fetch (JSON + token de sessão)
                       ▼
┌──────────────────────────────────────────────────────┐
│  Portal Colaborador API (Render)                     │
│  Node.js + Fastify + Zod                             │
│  • Sessão revogável • autorização por base/perfil    │
│  • E-mail da base via OAuth do Google (líder)        │
└──────────────────────┬───────────────────────────────┘
                       ▼
┌──────────────────────────────────────────────────────┐
│  PostgreSQL (Neon)                                   │
│  • Dados separados por base_id                       │
│  • Migrations versionadas                            │
└──────────────────────────────────────────────────────┘
```

- **Multi-base:** o colaborador entra informando a sigla da base; a autorização vem do vínculo conferido no servidor, nunca de dados enviados pelo navegador.
- **Papéis:** `MESTRE` (desenvolvedor, cria bases e líderes), `LIDER` (admin apenas da própria base) e `COLABORADOR`.
- **Comunicação:** 100% via JSON, sem framework no front; a URL da API fica em `src/js/config.js` (`API_BASE`).

---

## 🧩 Módulos

### 🔐 Autenticação e primeiro acesso
- Login por **base + matrícula + senha**, com sessão revogável emitida pela API.
- **Primeiro acesso:** quem ainda não tem senha informa base e matrícula, e o sistema pede o **código de ativação** (uso único, gerado pelo líder/Master) para criar a senha.
- Mostrar/ocultar senha com ícone de olho; mensagens de erro claras e específicas na tela.
- Menu principal com foto (ou inicial), nome, matrícula, badge de perfil e os cards dos módulos. O avatar é clicável para salvar/trocar a foto de perfil.
- Nova tentativa automática quando a API está "acordando" na hospedagem gratuita.

### 👑 Administrador Master
- Botão **Administrador Master** visível na tela inicial (a segurança fica na API: só sessão `MESTRE` usa as rotas `/mestre/*`).
- Painel para **criar base**, **criar líder** (com código de ativação), listar bases com seus líderes e atualizar/excluir líder (excluir desativa e encerra as sessões).
- Atualizar as próprias informações: foto, nome, e-mail e troca de senha.
- Modais por botões que limpam e fecham após o sucesso; botão **Voltar para o login**.

### 🛠️ Administração do líder
- **Novo Colaborador:** código, nome, função (ex.: Inspetor I, TST, Aux. de Inspetor) e foto; o cadastro gera o código de ativação.
- **Colaboradores criados:** somente quem o líder logado criou, com código de ativação da sessão ou status de ativação, ícones de atualizar/excluir e badges **🦺 EPI** e **🧾 RPC** para o líder corrigir quantidade, excluir movimentação (com estoque restaurado) ou excluir serviço do colaborador.
- **Novo EPI**, **Entrada de Estoque** e **Deletar EPI**.
- **📧 E-mail da base:** status da habilitação, destinatários de EPI e RPC (nome do destinatário + e-mail principal + Cc opcional), botão para ativar o e-mail do líder com Google e opção de excluir a autenticação para habilitar de novo. Os relatórios saem **da caixa do líder**, via OAuth do Google; sem habilitação, o envio é bloqueado com aviso, mas baixar o relatório continua liberado.

### 🦺 Controle de EPI
- Listagem com **estoque atual** calculado; retirada não passa do estoque e movimentações são transacionais.
- Retirada/devolução com confirmação em modal próprio e **histórico pessoal**.
- E-mail de movimentação (retirada, devolução e entrada) em modelo padronizado, enviado pelo e-mail habilitado do líder para o destinatário de EPI.
- Colaborador comum não exclui movimentação; o líder exclui restaurando o estoque.

### 💰 Prestação de Contas (RPC)
- Serviços/operações por colaborador, com **adiantamentos** e **despesas** (valores em centavos na API), comprovante em imagem com miniatura e visualização em modal na própria tela.
- Cada lançamento tem ícones de **atualizar** e **deletar**; serviço fechado bloqueia lançamentos e mostra só **Ver Relatório**.
- **Número do relatório sequencial** por base e ano (`0001-26`, reiniciando em `0001-27`).
- **Saldo anterior:** saldo em caixa de serviço fechado entra automaticamente no próximo serviço, nos cards, no relatório e no e-mail.
- Filtro **Ativos / Arquivados / Todos**, arquivar/desarquivar e excluir (excluir, só líder).
- Relatório para imprimir/baixar sempre liberado; envio por e-mail com PDF anexo pelo e-mail do líder, com saudação conforme o horário, nome do destinatário cadastrado e texto de saldo/reembolso conforme o fechamento.

### ⏰ Controle de Ponto (jornada 5x2)
- Jornada **5x2**: segunda a sexta, **8h/dia**, 40h/semana, sábado e domingo como DSR. Parâmetros configuráveis por base: base diária, teto de horas extras, máximo de dias consecutivos e dias de folga.
- Lançamento com cálculo no servidor (P1/P2, intervalo, extras e sobra); sábado, domingo e feriados com linha amarela no espelho e na lista.
- Fim de semana/feriado não completa a base de 8h: as horas são extras até o teto do dia, com P1 até metade do teto, 2h de descanso e o restante no P2. Dia útil: P1 até 4h, intervalo e P2.
- **Remanejamento:** o excedente acima do teto é distribuído para dias livres do período do cartão (26 do mês anterior a 25), para trás ou para frente, gerando linhas "Remanejado"; a sobra restante vai para a **folha de freelance**. Feriado nunca é destino: origem em fim de semana/feriado só remaneja para fim de semana e dia normal só para dia normal não-feriado. Editar o dia de origem regenera a árvore (com confirmação mostrando as horas por destino); excluir a origem remove remanejamentos e freelance gerados. Dia que recebeu remanejamento não é editado/excluído diretamente.
- **Bloqueio preventivo do 6º/7º dia consecutivo**, contando dias trabalhados e remanejados, na origem e em cada destino, atravessando virada de mês/ano — inclusive o dia de folga que emendaria dois blocos. O sistema sugere dia livre do período ou a folha de freelance.
- **Sobra de HE sem destino não salva:** o bonequinho operador avisa quantas horas faltam distribuir/remanejar.
- Espelho (cartão ponto) e folha freelance para impressão.

### ✉️ Mensagem ao líder e estoque público
- O bonequinho operador sugere **enviar mensagem ao líder**; o colaborador escreve assunto e corpo em modal e o líder recebe notificação (operário de mão levantada, "Mensagem de <nome>") no menu e avalia os pedidos na Administração, marcando como atendida/arquivada.
- **Relatório semanal de EPI:** toda sexta às 08:00, e-mail ao destinatário de EPI com as movimentações de sexta anterior a quinta (ou mensagem padrão sem movimento), com link **"acesse aqui para ver o estoque de EPI"**.
- **Página pública de estoque:** única tela além do login sem logar, somente leitura e sempre atualizada, acessível só pelo link assinado da base que o líder pode regenerar na Administração.

### 🚢 Daily Update (somente líder)
Report diário de navios de Marine Survey, visível apenas para o líder (a API também bloqueia colaborador).
- **Molde por base:** o líder cadastra apenas **nome do navio + OS interna**; os demais campos podem ser preenchidos automaticamente.
- **Preencher pela Programação:** upload da Programação de Atendimentos (PDF ou Excel, ou texto colado) filtra pela OS interna e preenche cliente, OS-CLIENT, serviço e porto/local. Campo já preenchido e divergente não é sobrescrito: vira aviso no resumo.
- **Atualizar pelo line-up ou prospecto:** upload do line-up Excel ou texto colado do agente atualiza status e datas (ETA/ATA, ETB/ATB, ETC) **somente dos navios já salvos no molde** — navio fora do report nunca entra. OS nova de navio já salvo é oferecida para adicionar com confirmação.
- Campo não encontrado ganha pendência editável **"informe aqui"**.
- **Gerar update** no formato do report, com asteriscos literais de negrito do WhatsApp (`*STATUS:*`), `AGW WP` nas datas estimadas e botões **Compartilhar** (o líder escolhe o grupo e confirma), **Copiar** e **Baixar .txt**. Sem envio automático. ETA/ETB vencidos viram **ATA/ATB** sem `AGW WP`; o molde é listado da data mais próxima para a mais distante, como no update gerado.
- **Direcionar demanda (👷🏻‍♂️):** em cada OS do molde, o líder direciona a atividade para um colaborador da base.

### 👷 Suas Demandas
- Card para todos os logados com as demandas direcionadas pelo líder (navio, OS e atividade), aviso do operador ao logar quando há demanda nova e acompanhamento das demandas da base para o líder.
- **✅ concluir** com confirmação, liberado só depois de passar o dia do ETC; **❌ não concluída** exige o motivo.
- **Notificações push e instalação (PWA):** botão explícito para ativar notificações no aparelho (demanda nova/ETA) e instalar o Portal na tela inicial; o service worker guarda só o app shell e nunca dados autenticados da API.

### 🗂️ Documentos
- **Unir PDFs:** escolha vários PDFs, ordene/remova e gere um único arquivo para baixar ou compartilhar, tudo no aparelho (pdf-lib carregado sob demanda).
- **Scanner:** câmera com captura de várias páginas, recorte simples, giro, contraste/brilho e preto-e-branco, gerando um PDF A4 para baixar ou compartilhar.

---

## 🎨 Interface e regras de UX

- **Confirmações sempre em modal próprio** — nunca `alert`/`confirm`/`prompt` nativos — abrindo na frente do modal que as chamou; clicar fora cancela.
- **Mensagens claras e específicas** por formulário/campo, que somem automaticamente; código de ativação fica visível por mais tempo para copiar.
- **Bonequinho operador 👷** animado por 20 segundos orientando o colaborador comum em EPI, RPC e Ponto (ex.: excluir dado é com o líder; sobra de HE para distribuir/remanejar). Não aparece para o líder.
- Cards expansíveis ao clicar nos formulários, seguindo a mesma estrutura visual das demais páginas.
- CSS em `rem`, responsivo, com layout de impressão para cartão ponto, freelance e relatório RPC.

### 🦶 Footer reutilizável
Componente `<portal-footer titulo="...">` definido uma única vez em `src/js/ui.js`, com CSS único em `global.css`, usado em todas as páginas com o título de cada módulo. Ao passar o mouse, focar pelo teclado ou clicar/tocar, aparecem os badges sociais: **LinkedIn Developer**, **LinkedIn Marine Survey** e **GitHub**. Nas páginas de impressão o footer é ocultado.

### 🖼️ Favicons por módulo
Cada módulo tem seu favicon conforme a função (PNG 32x32, PNG 16x16 e `.ico` em `src/assets/favicon/`): login, EPI, RPC, Ponto, Daily Update (🚢) e Master (👨‍💻).

---

## 🛠️ Tecnologias

| Camada | Tecnologias |
|---|---|
| **Front-end** | HTML5, CSS3 (Flexbox, Grid, `rem`, impressão), JavaScript ES6+ (módulos), Web Components |
| **Back-end** | Portal Colaborador API — Node.js, Fastify, Zod (repositório separado) |
| **Banco de Dados** | PostgreSQL (Neon) |
| **Hospedagem** | GitHub Pages (front) + Render (API), planos gratuitos |
| **E-mail** | Gmail API via OAuth do Google do líder da base |
| **Leitura de arquivos** | SheetJS (line-up/programação em Excel) e pdf.js (programação em PDF), via CDN |
| **Versionamento** | Git (Conventional Commits) |

---

## 📂 Estrutura do Repositório

```text
Portal-Colaborador/
├── index.html                     # Login + menu de módulos (4 cards; Daily Update só líder)
├── manifest.json
├── src/
│   ├── html/
│   │   ├── admin.html             # Administração do líder
│   │   ├── master.html            # Administrador Master
│   │   ├── epi.html
│   │   ├── rpc.html
│   │   ├── rpc-relatorio.html
│   │   ├── ponto.html
│   │   ├── ponto-espelho.html
│   │   ├── ponto-freelance.html
│   │   ├── daily-update.html      # Daily Update (somente líder)
│   ├── css/
│   │   ├── global.css             # base comum + footer reutilizável
│   │   ├── index.css
│   │   ├── admin.css
│   │   ├── epi.css
│   │   ├── rpc.css
│   │   ├── rpc-relatorio.css
│   │   ├── ponto.css
│   │   ├── ponto-espelho.css
│   │   ├── ponto-freelance.css
│   │   └── daily-update.css
│   ├── js/
│   │   ├── config.js              # API_BASE (URL da API)
│   │   ├── auth.js                # sessão, login e primeiro acesso
│   │   ├── ui.js                  # helpers, modais, perfil e <portal-footer>
│   │   ├── index.js
│   │   ├── admin.js
│   │   ├── master.js
│   │   ├── epi.js
│   │   ├── rpc.js
│   │   ├── rpc-relatorio.js
│   │   ├── ponto.js
│   │   ├── ponto-espelho.js
│   │   ├── ponto-freelance.js
│   │   └── daily-update.js
│   └── assets/
│       ├── img/                   # banners e ícones dos módulos
│       ├── favicon/               # favicon por módulo
│       └── doc/
└── README.md
```

---

## 🚀 Como rodar

### Produção (GitHub Pages)
1. A branch `main` é publicada pelo GitHub Pages (pasta raiz).
2. O front consome a API em `src/js/config.js` (`API_BASE`).

### Localmente
Sirva a pasta do projeto com qualquer servidor estático e abra pelo endereço local, por exemplo com a extensão **Live Server** do VS Code:

```text
http://127.0.0.1:5500/index.html
```

> Use `127.0.0.1` (não `0.0.0.0`) para o retorno do OAuth do Google e o CORS da API funcionarem no teste local. A API hospedada já libera as origens locais de desenvolvimento.

---

## 🔒 Segurança e Privacidade

- **Autorização no servidor:** identidade, base e perfil vêm da sessão e são conferidos no banco; o navegador não prova quem é.
- **Sessão revogável** com expiração; excluir/desativar usuário encerra as sessões dele.
- **Primeiro acesso** somente com código de ativação de uso único (no banco fica só o hash).
- **E-mail da base** sai da caixa do líder via OAuth do Google, com escopo mínimo de envio e token criptografado no servidor.
- **Segredos fora do repositório:** nenhuma senha, token ou connection string neste código; ficam em variáveis de ambiente da API.
- **Excluir é do líder** nos dados dos colaboradores (EPI/RPC), com a API bloqueando também no servidor.

---

## 🧪 Status do Projeto (BETA 3.0)

| Módulo | Status |
|---|---|
| Autenticação / primeiro acesso (multi-base) | ✅ Implementado |
| Administrador Master (bases e líderes) | ✅ Implementado |
| Administração do líder | ✅ Implementado |
| Controle de EPI | ✅ Implementado |
| Prestação de Contas (RPC) | ✅ Implementado |
| Controle de Ponto 5x2 (remanejamento/freelance/bloqueio 6º-7º dia) | ✅ Implementado |
| Daily Update (somente líder) | ✅ Implementado |
| E-mail da base via OAuth do líder | ✅ Implementado |
| Footer reutilizável + favicons por módulo | ✅ Implementado |
| Migração dos dados antigos das planilhas | ✅ Concluído — dados importados para o PostgreSQL; o sistema não depende mais de planilhas |
| Comprovantes em storage privado | 🔄 Planejado |

---

## 👨‍💻 Autor

**Bruno Teixeira**
Inspetor e líder de base em Marine Survey · Desenvolvedor Full-Stack Jr
- GitHub: [github.com/brunotxrs](https://github.com/brunotxrs)
- LinkedIn (Developer): [linkedin.com/in/bruno-txrs](https://www.linkedin.com/in/bruno-txrs/)
- LinkedIn (Marine Survey): [linkedin.com/in/brunotxrs](https://www.linkedin.com/in/brunotxrs/)

---

## 📄 Licença

&copy; 2026 **Portal do Colaborador**.
Desenvolvido por **Bruno Teixeira**. Todos os direitos reservados.
