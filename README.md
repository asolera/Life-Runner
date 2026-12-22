# Life Runner

<p align="center">
  <img src="src/assets/images/life_bunny_illustration_1797963831480.jpg" alt="Ilustração da coelha Life" width="220" />
</p>

<p align="center">
  Um jogo 3D <em>endless runner</em> vertical (mobile-first) feito em <strong>Three.js</strong>, <strong>React</strong> e <strong>TypeScript</strong> em homenagem à coelha <strong>Life</strong>.
</p>

<p align="center">
  <a href="https://asolera.github.io/Life-Runner/"><strong>Jogar Life Runner Agora →</strong></a>
</p>

---

## Sobre o Jogo

Ajude a **Life** — uma coelha marrom de patinhas brancas, rabicó branquinho e uma manchinha charmosa no nariz — na sua corrida infinita de volta para casa em uma pista de **3 faixas**.

A jornada alterna suavemente entre **3 biomas** que se repetem continuamente:
1. **Saída da Escola (Urbano):** asfalto, muros de tijolinhos, portão escolar, árvores na calçada, postes, carros, gatos e cachorros.
2. **Floresta / Jardim:** trilha de terra e grama, cercas de madeira, pinheiros, flores, troncos baixos, galhos altos e buracos.
3. **Bairro / Chegada em Casa (Residencial):** pôr do sol acolhedor, casas com telhados e janelas iluminadas, portões, caixas de correio e vizinhança arborizada.

---

## Destaques

- **Curvas 3D progressivas:** a pista começa reta e vai introduzindo curvas cada vez mais frequentes e desafiadoras conforme o tempo passa.
- **Faixas de aceleração (Turbo):** painéis luminosos surgem aleatoriamente nas faixas livres, dando um impulso temporário de velocidade com partículas e FOV dinâmico.
- **Comidas hierárquicas:**
  - **Alface:** `+5` pontos (no chão)
  - **Cenoura:** `+10` pontos (posições médias)
  - **Brócolis Dourado / Morango Brilhante:** `+25` pontos (flutuando no ar com feixe dourado e asinhas — pule para alcançar!)
- **Áudio 100% procedural (Web Audio API):** música de fundo alegre e efeitos sonoros gerados em tempo real, com botões independentes para ligar/desligar música e efeitos.
- **Recorde local:** salva automaticamente a maior pontuação no `localStorage` do navegador.
- **Pronto para modelo `.glb`:** a construção da personagem está isolada em `createPlayerModel()` (`src/game/playerModel.ts`), com instruções comentadas para substituir por um modelo `.glb` via `GLTFLoader`.

---

## Controles

| Ação | Celular (Touch) | Computador (Teclado) |
| :--- | :--- | :--- |
| **Trocar de faixa** | Deslizar para esquerda / direita | `←` `→` ou `A` / `D` |
| **Pular** | Deslizar para cima ou toque rápido no chão | `↑`, `W` ou `Espaço` |
| **Abaixar / Cair rápido** | Deslizar para baixo | `↓` ou `S` |
| **Ligar / desligar música** | Botão de nota musical no topo | `M` |

*(Dica: existe um pequeno segredo fofo escondido para quem testar tocar na tela enquanto a Life estiver no ar...)*

---

## Estrutura do Projeto

```text
.
├── .github/workflows/deploy.yml   # Deploy automático no GitHub Pages
├── public/
│   └── .nojekyll                  # Evita processamento Jekyll no GitHub Pages
├── src/
│   ├── assets/images/             # Ilustração da Life usada na tela inicial
│   ├── game/
│   │   ├── GameEngine.ts          # Motor 3D, física, curvas, turbo e colisões
│   │   ├── audio.ts               # Música de fundo e SFX via Web Audio API
│   │   ├── biomes.ts              # Paletas e transições suaves entre biomas
│   │   ├── playerModel.ts         # Modelo procedural da Life (pronto para GLTFLoader)
│   │   ├── textures.ts            # Texturas procedurais (asfalto, grama, sombra)
│   │   ├── types.ts               # Tipagens TypeScript
│   │   └── worldModels.ts         # Obstáculos, verduras, faixas turbo e cenários
│   ├── App.tsx                    # Interface mobile-first, HUD, controles e modal de ajuda
│   ├── index.css                  # Estilos globais e animações CSS
│   └── main.tsx                   # Ponto de entrada React
├── index.html
├── package.json
└── vite.config.ts                 # Configurado com base: './' para GitHub Pages
```

---

## Rodando Localmente

Pré-requisito: **Node.js 20+**.

```bash
# 1. Instale as dependências
npm install

# 2. Inicie o servidor de desenvolvimento
npm run dev

# 3. Gere o build de produção (opcional)
npm run build
```

---

## Como Hospedar no GitHub Pages

Este projeto já está configurado com `base: './'` no `vite.config.ts` e workflow automático em `.github/workflows/deploy.yml`.

1. Crie um repositório no GitHub e envie este projeto para a branch **`main`**.
2. No repositório do GitHub, acesse **Settings → Pages**.
3. Em **Build and deployment → Source**, selecione **GitHub Actions**.
4. A cada novo push na branch `main` (ou executando manualmente na aba **Actions**), o jogo é compilado e publicado automaticamente em:
   [https://asolera.github.io/Life-Runner/](https://asolera.github.io/Life-Runner/)
