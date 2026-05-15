# TechHacker_Roteiro4

# Monitor de Rastreamento

Extensão para Firefox que detecta e apresenta ao usuário os principais vetores de rastreamento e violação de privacidade presentes na navegação web moderna: conexões a domínios de terceira parte, cookies (com classificação), uso de Web Storage, técnicas de browser fingerprinting e tentativas de redirecionamento cross-domain.

---

## Sumário

- [Instalação](#instalação)
- [Como usar](#como-usar)
- [Funcionalidades](#funcionalidades)
- [Metodologia do Privacy Score](#metodologia-do-privacy-score)
- [Estrutura do projeto](#estrutura-do-projeto)
- [Testes realizados](#testes-realizados)
- [Limitações conhecidas](#limitações-conhecidas)
- [Tecnologias e APIs](#tecnologias-e-apis)

---

## Instalação

A extensão usa WebExtensions API com Manifest V2 e requer Firefox versão 115 ou superior.

1. Clone este repositório:
   ```bash
   git clone https://github.com/GustavoTBraga/TechHacker_Roteiro4.git
   cd TechHacker_Roteiro4
   ```

2. Abra o Firefox e acesse: `about:debugging#/runtime/this-firefox`

3. Clique em **"Carregar extensão temporária..."**

4. Selecione o arquivo `manifest.json` na raiz do projeto.

5. Fixe o ícone da extensão na barra de ferramentas para acesso rápido (clique no ícone de quebra-cabeça → engrenagem ao lado de "Monitor de Rastreamento" → "Fixar na barra de ferramentas").

---

## Como usar

1. Navegue normalmente para qualquer site.
2. Clique no ícone da extensão na barra de ferramentas.
3. O popup apresenta um relatório completo da página atual:
   - Privacy Score com nota (A–D)
   - Domínios de terceira parte contactados e tipos de recurso
   - Estatísticas de cookies (1ª/3ª parte, sessão/persistente, supercookies)
   - Chaves armazenadas via Web Storage e IndexedDB
   - Técnicas de fingerprinting detectadas
   - Alertas de redirecionamento cross-domain

<!-- IMAGEM: screenshot do popup em uma página limpa (example.com) mostrando score A -->
![Popup em página limpa](screenshots/popup-example-com.png)

---

## Funcionalidades

### 1. Detecção de domínios de terceira parte

Captura todas as requisições HTTP feitas pela página via `webRequest.onCompleted` e classifica cada uma como primeira ou terceira parte comparando o domínio registrável (eTLD+1) com o domínio principal da aba.

Para cada domínio externo são listados:
- Nome do domínio
- Tipos de recurso solicitados (script, image, stylesheet, sub_frame, xmlhttprequest, etc.)

<!-- IMAGEM: screenshot do popup em g1.globo.com mostrando dezenas de domínios -->
![Domínios de terceira parte no g1](screenshots/popup-g1-com.png)

### 2. Detecção de hijacking

Monitora `webRequest.onBeforeRedirect` para identificar redirecionamentos de `main_frame` entre domínios distintos, que podem indicar tentativas de sequestro de navegação ou tracking redirects.

<!-- IMAGEM: screenshot mostrando o alerta de hijacking httpbin.org → example.com -->
![Alerta de hijacking](screenshots/hijack-redirect.png)

### 3. Web Storage e IndexedDB

Injeta um script no contexto da página que sobrescreve `Storage.prototype.setItem` e `indexedDB.open` para registrar cada operação de escrita. O relatório exibe:
- API utilizada (localStorage, sessionStorage, IndexedDB)
- Chave gravada
- Tamanho em bytes
- Domínio responsável pela operação

### 4. Análise de cookies

Usa a API `cookies.getAll` para inspecionar todos os cookies setados pelos domínios contactados durante a navegação. Cada cookie é classificado em:

- **Primeira vs. terceira parte:** comparação por domínio registrável.
- **Sessão vs. persistente:** baseado na propriedade `session` do cookie.
- **Supercookies via ETag:** heurística que detecta valores de cabeçalho `ETag` repetidos entre múltiplas requisições do mesmo domínio.

### 5. Browser fingerprinting

O script injetado intercepta chamadas a APIs comumente usadas para fingerprinting:

| Técnica | Métodos monitorados |
|---|---|
| Canvas | `HTMLCanvasElement.toDataURL`, `CanvasRenderingContext2D.getImageData` |
| WebGL | `getParameter` com constantes `UNMASKED_VENDOR_WEBGL` (37445) e `UNMASKED_RENDERER_WEBGL` (37446) |
| AudioContext | `createOscillator`, `createDynamicsCompressor` |

Apenas métodos distintos são listados no relatório (não a contagem total), refletindo a diversidade de técnicas em uso pela página.

<!-- IMAGEM: screenshot do popup em amiunique.org com 4 técnicas detectadas -->
![Fingerprinting detectado](screenshots/amiunique-fingerprint.png)

### 6. Privacy Score

Pontuação de 0 a 100 calculada a partir dos sinais detectados, exibida com nota de A a D.

---

## Metodologia do Privacy Score

A pontuação parte de 100 e subtrai penalidades conforme a tabela abaixo. Cada peso reflete o impacto do vetor sobre a privacidade real do usuário, ponderado pela facilidade com que pode ser usado para identificação persistente.

| Categoria | Penalidade | Justificativa |
|---|---|---|
| Domínios de terceira parte | −1 por domínio (máx. −25) | Cada conexão externa é uma oportunidade de coleta. O teto de 25 evita que um único site domine totalmente a nota. |
| Cookies de 3ª parte | −2 por cookie (máx. −15) | Cookies de 3ª parte são o vetor histórico de cross-site tracking. Peso maior por unidade porque carregam identificadores persistentes. |
| Cookies persistentes | −1 por cookie (máx. −10) | Mesmo de 1ª parte, cookies persistentes permitem reconhecimento entre sessões. Peso menor porque podem ser legítimos (sessão de usuário, idioma). |
| Cada técnica distinta de fingerprinting | −5 | Fingerprinting sobrevive à limpeza de cookies e ao modo privativo. Cada técnica adicional aumenta significativamente a entropia do identificador. |
| Supercookies (ETag) detectados | −10 (binário) | Supercookies contornam controles tradicionais de privacidade e são intencionais — sua presença é um sinal forte. |
| Alertas de hijacking | −15 (binário) | Redirecionamentos cross-domain em `main_frame` são incomuns em navegação legítima e podem indicar tracking pixels ou exploração. |

### Faixas de classificação

| Score | Grade | Interpretação |
|---|---|---|
| 85–100 | A | Página respeita a privacidade |
| 70–84 | B | Rastreamento leve, dentro do esperado |
| 50–69 | C | Rastreamento significativo |
| 0–49 | D | Página altamente invasiva |

### Decisões de design

- **Tetos por categoria** evitam que um único vetor zere a nota. Um portal de notícias com 200 domínios de 3ª parte não é necessariamente "pior" que um com 50; a partir de certo ponto, o impacto satura.
- **Sinais binários** (supercookies, hijacking) recebem penalidade fixa porque sua presença é o sinal — a quantidade exata é menos informativa.
- **Cookies persistentes de 1ª parte** recebem peso baixo porque podem ser legítimos (preferências do usuário, autenticação).
- **Fingerprinting tem peso alto por técnica distinta** porque a combinação de Canvas + WebGL + Audio gera identificadores praticamente únicos, mesmo sem cookies.

---

## Estrutura do projeto

```
monitor-rastreamento/
├── manifest.json            # Declaração da extensão e permissões
├── background.js            # Script persistente: webRequest, cookies, mensagens
├── content_script.js        # Injetado em cada página: ponte entre injected.js e background
├── injected.js              # Roda no contexto da página: sobrescreve APIs nativas
├── popup/
│   ├── popup.html           # Interface do popup
│   ├── popup.css            # Estilos do popup
│   └── popup.js             # Lógica de renderização e cálculo do Privacy Score
├── icons/
│   ├── icon-48.png
│   └── icon-96.png
└── README.md
```

### Como os componentes se comunicam

```
┌──────────────────────┐  postMessage   ┌────────────────────┐
│    injected.js       │ ─────────────► │ content_script.js  │
│  (contexto da pág.)  │                │ (contexto isolado) │
└──────────────────────┘                └─────────┬──────────┘
                                                  │ runtime.sendMessage
                                                  ▼
                              ┌──────────────────────────────┐
                              │       background.js          │
                              │   webRequest, cookies, etc.  │
                              └─────────────┬────────────────┘
                                            │ runtime.sendMessage
                                            ▼
                              ┌──────────────────────────────┐
                              │         popup.js             │
                              │     (ao clicar no ícone)     │
                              └──────────────────────────────┘
```

---

## Testes realizados

A extensão foi validada em sites com diferentes perfis de rastreamento:

### example.com — baseline limpo

Página estática sem recursos externos, cookies ou scripts. Resultado esperado: score 100, grade A, todas as listas vazias.

<!-- IMAGEM: popup no example.com com score 100 -->
![Teste example.com](screenshots/popup-example-com.png)

### CoverYourTracks (EFF) — fingerprinting controlado

Site de teste da Electronic Frontier Foundation que executa Canvas, WebGL e ETag tracking de propósito. Resultado obtido: score 76 (B), com Canvas e WebGL detectados, e 12 supercookies ETag.

<!-- IMAGEM: popup no coveryourtracks.eff.org -->
![Teste CoverYourTracks](screenshots/coveryourtracks.png)

### amiunique.org — fingerprinting completo

Plataforma de pesquisa sobre fingerprinting. Resultado obtido: as quatro técnicas monitoradas foram detectadas (Canvas, WebGL, AudioContext.createOscillator e createDynamicsCompressor).

<!-- IMAGEM: popup no amiunique.org -->
![Teste amiunique](screenshots/amiunique-fingerprint.png)

### g1.globo.com — portal de notícias real

Cenário de rastreamento massivo: 130 domínios de terceira parte contactados, 11 cookies persistentes, 19 supercookies ETag detectados e múltiplas escritas em localStorage. Resultado: score 55 (C).

<!-- IMAGEM: popup no g1.globo.com -->
![Teste g1](screenshots/popup-g1-com.png)

### Redirect cross-domain (httpbin)

Forçado um redirect via `https://httpbin.org/redirect-to?url=https://example.com` para validar a detecção de hijacking. O alerta `cross_domain_redirect: httpbin.org → example.com` foi corretamente registrado.

<!-- IMAGEM: popup com alerta de hijacking -->
![Teste hijacking](screenshots/hijack-redirect.png)

### Observação importante sobre cookies de 3ª parte

Durante os testes em portais com 130+ domínios externos, **nenhum cookie de terceira parte foi detectado**. Isso reflete a proteção **Total Cookie Protection** do Firefox, ativa por padrão desde 2022, que isola cookies por contexto de navegação. Trackers ainda conseguem fazer requisições (e por isso aparecem na lista de domínios), mas não conseguem persistir identificadores via cookies. Os supercookies via ETag e o fingerprinting persistente em localStorage observados (ex.: chave `myFp` com ~400 KB no amiunique.org) confirmam que rastreadores migraram para técnicas que contornam essa proteção, justificando a relevância da detecção de fingerprinting.

---

## Limitações conhecidas

- **Heurística de eTLD+1 simplificada:** a comparação de domínio registrável usa os dois últimos rótulos do hostname. Isso funciona para `.com`, `.net`, `.org`, mas não trata corretamente sufixos compostos como `.com.br` ou `.co.uk`. Uma implementação completa exigiria a Public Suffix List da Mozilla.

- **HSTS supercookies:** o enunciado menciona detecção de supercookies via HSTS, mas a API `webRequest` do Firefox não expõe diretamente o estado do cache HSTS. A detecção implementada cobre apenas a variante via ETag.

- **Cookie syncing não é detectado explicitamente:** seria necessário cruzar valores de cookies com parâmetros de query strings entre domínios. A heurística não foi implementada nesta versão; os domínios de terceira parte detectados servem como proxy aproximado.

- **Heurística simples de fingerprinting:** uma única chamada a `toDataURL` é tratada como sinal. Sites legítimos (editores de imagem, jogos canvas) podem disparar falso positivo. Uma heurística mais robusta combinaria múltiplas chamadas em janela de tempo curta.

- **Extensão temporária:** sem assinatura pela Mozilla, a extensão precisa ser recarregada a cada reinício do Firefox.

---

## Tecnologias e APIs

- **WebExtensions API (Manifest V2)** — Firefox-only, escolhido por manter suporte à `webRequest` bloqueante, mais expressiva que `declarativeNetRequest` do Chrome (MV3).
- **`webRequest`** — captura de requisições, cabeçalhos e redirecionamentos.
- **`webNavigation`** — detecção do início de navegações principais.
- **`cookies`** — inspeção de cookies por domínio.
- **`runtime.sendMessage` + `window.postMessage`** — comunicação entre os três contextos (página, content script, background).
- **Monkey patching** de APIs nativas (`Storage.prototype`, `HTMLCanvasElement.prototype`, `WebGLRenderingContext.prototype`, `AudioContext.prototype`) no script injetado.

---

## Referências

- [MDN — WebExtensions API](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API)
- [Cover Your Tracks (EFF)](https://coveryourtracks.eff.org)
- [Am I Unique?](https://amiunique.org)
- [Mozilla — Total Cookie Protection](https://blog.mozilla.org/en/products/firefox/firefox-rolls-out-total-cookie-protection-by-default-to-all-users-worldwide/)