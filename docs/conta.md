# Minha conta

A página /conta/ usa os mesmos usuários, sessões e credenciais de Google e SMTP de /dominios/. A confirmação e a recuperação preservam a skill ou a busca de domínio pelo destino interno validado no envio.

As edições gratuitas são liberadas a qualquer usuário autenticado. O download pago exige uma compra aprovada para aquela conta e skill.

## Publicação

Distribuir por canal privado os 16 arquivos UTF-8 em private-skills/<slug>/SKILL.md conforme library.FREE. Não colocar em web ou no Git. O serviço domains-api monta a pasta em /skills em modo leitura. Garantir leitura pelo UID 65534 no container. Guardar cópia privada das versões liberadas.

Publicar web e domains-api juntos. Confirmar que /api/domains/config tem o cliente Google e email_ready. Testar em HTTPS o envio de confirmação, a entrada pelo Google, os 32 downloads gratuitos e os quatro completos, a recuperação e a saída. Sem sessão, /api/domains/skills/orcamento-inteligente/zip deve retornar 401. Uma resposta 503 autenticada requer conferir a montagem e permissões.

Rodar python -m unittest em apps/domains-api e npm run check na raiz. Os testes de biblioteca usam arquivos temporários e identidade simulada.

## Loja de skills

Além da edição Essencial, somente orcamento-inteligente e analista-de-editais contêm completa.md. O servidor acrescenta esse módulo à edição Essencial e identifica a pasta e o nome da versão completa com o sufixo -completa. A loja só oferece compra com o arquivo presente, HTTPS, modo de produção e credenciais de vendedor e webhook. Os preços em centavos são definidos em shop.PRODUCTS. O catálogo busca /api/domains/prices. As compras conservam o valor original.

A preferência do Checkout Pro usa /api/domains/webhooks/skills para notificações assinadas. A volta à conta e o botão de conferência consultam o provedor para recuperar falhas de notificação. A liberação depende da consulta do pagamento pelo servidor e da associação da compra ao usuário. A tabela skill_orders fica no mesmo volume persistente de usuários. Não expor arquivos privados ou registrar credenciais nos logs.

## Inventário das edições gratuitas

- analista-de-editais
- arquitetura-editorial
- caneca-3d
- capa-de-disco
- configurador-3d
- convite-animado
- fones-3d
- foto-de-produto
- oferta-animada
- orcamento-inteligente
- perfumaria-3d
- rotulo-de-cafe
- site-de-produto
- video-de-produto
- vinheta-com-voz
- vinheta-musical

## Operação

A área /conta/ mostra somente dados da sessão. /painel/ continua público e separado. /gestao/ busca /api/domains/sales com sessão verificada e autorização explícita no servidor. A tabela managers começa vazia. Para habilitar uma conta confirmada pela responsável, inserir nela apenas o id da pessoa verificada. Remover a linha revoga o acesso nas próximas requisições.

Conferir duplicidades e disputas pelo ID no Mercado Pago. As notificações atualizam cada pagamento. A disputa suspende a entrega desse pagamento e bloqueia a recompra. A equipe decide sobre estornos de skills fora do painel. O histórico anterior à migração só contém o último pagamento que o sistema antigo preservou. As datas financeiras indicam atualização local e os valores são brutos.

O atendimento assistido registra a solicitação sem cobrar. Após conferir os comprovantes externos, registrar recebimento, depois registro e validade. Renovação requer nova referência, valor e data posterior. O histórico em receipts preserva o operador e a referência. Não inserir dados pessoais no campo de referência. O painel não efetua registro, cobrança ou renovação no fornecedor.
