# Minha conta

A página /conta/ usa os mesmos usuários, sessões e credenciais de Google e SMTP de /dominios/. Os links novos de recuperação e verificação abrem /conta/. Links antigos continuam funcionando em /dominios/.

As edições gratuitas são liberadas a qualquer usuário autenticado. O catálogo não concede direitos sobre futuras edições pagas. Antes de criar rotas de produtos pagos, implementar a conferência da compra por usuário no servidor.

## Publicação

Distribuir separadamente os dois arquivos UTF-8 por canal privado. Na raiz do projeto na VPS, disponibilizar private-skills/orcamento-inteligente/SKILL.md e private-skills/analista-de-editais/SKILL.md. Não colocar em web ou no Git. O serviço domains-api monta a pasta em /skills em modo leitura. Garantir leitura pelo UID 65534 no container. Guardar cópia privada das versões liberadas.

Publicar web e domains-api juntos. Confirmar que /api/domains/config tem o cliente Google e email_ready. Testar em HTTPS o envio de confirmação, a entrada pelo Google, os quatro downloads, a recuperação e a saída. Sem sessão, /api/domains/skills/orcamento-inteligente/zip deve retornar 401. Uma resposta 503 autenticada requer conferir a montagem e permissões.

Rodar python -m unittest em apps/domains-api e npm run check na raiz. Os testes de biblioteca usam arquivos temporários e identidade simulada.
