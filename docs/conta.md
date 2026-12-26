# Minha conta

A página /conta/ usa os mesmos usuários, sessões e credenciais de Google e SMTP de /dominios/. Os links novos de recuperação e verificação abrem /conta/. Links antigos continuam funcionando em /dominios/.

As edições gratuitas são liberadas a qualquer usuário autenticado. O download pago exige uma compra aprovada para aquela conta e skill.

## Publicação

Distribuir separadamente os dois arquivos UTF-8 por canal privado. Na raiz do projeto na VPS, disponibilizar private-skills/orcamento-inteligente/SKILL.md e private-skills/analista-de-editais/SKILL.md. Não colocar em web ou no Git. O serviço domains-api monta a pasta em /skills em modo leitura. Garantir leitura pelo UID 65534 no container. Guardar cópia privada das versões liberadas.

Publicar web e domains-api juntos. Confirmar que /api/domains/config tem o cliente Google e email_ready. Testar em HTTPS o envio de confirmação, a entrada pelo Google, os quatro downloads, a recuperação e a saída. Sem sessão, /api/domains/skills/orcamento-inteligente/zip deve retornar 401. Uma resposta 503 autenticada requer conferir a montagem e permissões.

Rodar python -m unittest em apps/domains-api e npm run check na raiz. Os testes de biblioteca usam arquivos temporários e identidade simulada.

## Loja de skills

Além da edição Essencial, cada pasta privada contém completa.md. O servidor acrescenta esse módulo à edição Essencial e identifica a pasta e o nome da versão completa com o sufixo -completa. A loja só oferece compra com o arquivo presente, HTTPS, modo de produção e credenciais de vendedor e webhook. Os preços em centavos são definidos em shop.PRODUCTS. Atualizar os cartões em web/index.html junto com qualquer alteração de preços.

A preferência do Checkout Pro usa /api/domains/webhooks/skills para notificações assinadas. A volta à conta e o botão de conferência consultam o provedor para recuperar falhas de notificação. A liberação depende da consulta do pagamento pelo servidor e da associação da compra ao usuário. A tabela skill_orders fica no mesmo volume persistente de usuários. Não expor arquivos privados ou registrar credenciais nos logs.
