# Piremaxx Gestor — Contexto do projeto

> Leia este arquivo primeiro. Ele resume o sistema para você NÃO precisar vasculhar a pasta inteira.
> Só abra outros arquivos se a tarefa exigir, e apenas os citados na seção "Onde mexer".

## O que é
Plataforma web de vendas com vários vendedores, em produção em **piremaxxgestor.com** (Hostinger, deploy automático pelo Git — branch `main` do repo `DiversosPrint/piremaxxgestor`).
Node puro (sem framework): `server.js` serve as páginas HTML/JS estáticas e a API. Dados no servidor em `database.json`. Front guarda cópia local em `localStorage` e sincroniza com o servidor (PWA: `sw.js`, `pwa.js`, `manifest.webmanifest`).

## Regras de negócio (não quebrar)
1. **Visibilidade:** cada vendedor vê SOMENTE as próprias vendas. Quem tem controle total (master/admin) vê tudo.
2. **Usuários:** nomes, logins e privilégios vêm do **gerenciamento de usuários** (chave `piremaxx_usuarios`). É a fonte da verdade — não crie outra lista.
   - Master = `perfil` admin/administrador/master **OU** `permissoes.configuracoes === true`.
   - Telas: `conta-usuarios.html` e `configuracoes.html` editam a mesma chave.
3. **Protocolo:** venda cancelada/excluída mantém o número de protocolo PARA SEMPRE. Nunca reutilizar, nunca renumerar venda existente (ativa ou cancelada). Venda nova que colidir recebe o próximo número livre, pulando números de canceladas/excluídas.
4. **Histórico de excluídos:** `piremaxx_vendas_excluidas` + `deletedSaleCodes`. Histórico só apaga venda ativa se for a MESMA venda (mesmo código + `createdAt`).

## Como funciona a sincronização de vendas
- Venda nasce no aparelho com `isPendingSync: true` e sobe via `POST /api/sales/save` (servidor força `vendor/vendorLogin/vendorId` da sessão para vendedor comum).
- Sync de reserva (`runTwoWaySync` em `menu-lateral.js`, a cada ~12s, ao abrir/focar/reconectar) empurra `localSales` via `POST /api/storage`; leitura via `GET /api/storage` (servidor filtra por vendedor; master recebe tudo).
- Gravações no `database.json` são serializadas por fila no servidor (`enqueueDbMutation`) — não remova.
- Ao alterar arquivos do front, incremente `ASSET_VERSION` no `server.js` para forçar atualização nos aparelhos.

## Onde mexer (arquivos principais)
| Assunto | Arquivos |
|---|---|
| Servidor, API, login/sessão, filtro de visibilidade, protocolos | `server.js` |
| Tela e lógica de vendas, geração de protocolo no front | `vendas.js`, `vendas.html` |
| Menu, sincronização (`runTwoWaySync`), interceptação de `setItem` | `menu-lateral.js` |
| Gerenciamento de usuários e privilégios | `conta-usuarios.html`, `configuracoes.html` |
| Proteção de páginas / sessão no front | `auth-guard.js` |

## Não leia sem necessidade (economia de tokens)
Pastas `planilhas/`, `egestor-local/`, `novo layout/`, `public/` (assets), imagens, backups, `.zip`, manuais e arquivos HTML de outras telas (`clientes.html`, `compras.html`, `financeiro.html`) — só abra se a tarefa for especificamente sobre eles.

## Como trabalhar neste projeto
- Correção mínima: mexa só nos arquivos necessários, sem refatorar o resto.
- Antes de alterar, diga a causa e quais trechos vai mexer.
- Teste com usuários fictícios (admin + 2 vendedores): vendedor vende e admin vê; outro vendedor NÃO vê; cancelada mantém o protocolo.
- Nunca exponha senhas/credenciais que existam no código.
