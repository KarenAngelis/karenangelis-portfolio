# Verificação de compras e acesso

A ordem segue a auditoria de usabilidade. As verificações locais usam dados fictícios, navegador Chrome e serviços de pagamento, Google e e-mail simulados. Não validam liquidação bancária, entrega de e-mail ou registro real. O acesso operacional depende de autorização no servidor.

| Item | Área | Implementação |
| --- | --- | --- |
| 1 | Pagamentos | Pagamentos individuais com alerta de duplicidade e repetição idempotente. Estorno de skill exige análise humana. |
| 2 | Pagamentos | Disputa suspende a entrega daquele pagamento e impede recompra. |
| 3 | Pagamentos | Vencimento em 30 minutos. Conferência das tentativas antes de outra preferência. |
| 4 | Pagamentos | Falha do provedor fica pendente no servidor. Retentativa pela biblioteca sem depender da URL. |
| 5 | Pagamentos | Mensagens específicas para os estados do provedor. |
| 6 | Pagamentos | Retomar o link vigente e conferir o pedido em ação secundária. |
| 7 | Biblioteca | Compradas no início da biblioteca com contador e filtro. |
| 8 | Biblioteca | Retorno de erro junto ao botão acionado. |
| 9 | Domínios | Link de domínio removido após 30 minutos, preservando a janela de conciliação. |
| 10 | Domínios | Validade passada pede confirmação. Aviso de renovação a 30 dias. |
| 11 | Domínios | Resultado da tentativa separado do registro do domínio. |
| 12 | Domínios | Solicitação voluntária com referência, baixa manual, registro e renovação com histórico. |
| 13 | Biblioteca | Identificação de Essencial gratuita e Completa paga. |
| 14 | Biblioteca | Download da edição completa antes da gratuita com formato e edição. |
| 15 | Biblioteca | Pedidos privados com data, valor original, número, situação e suporte. |
| 16 | Biblioteca | Avisos de confirmação e falha da biblioteca independentes. |
| 17 | Login | Destino interno da skill no e-mail sem armazenamento compartilhado entre abas. |
| 18 | Login | Retorno à loja com nova pesquisa do domínio selecionado. |
| 19 | Login | Preparação do Google renovada a cada quatro minutos com desafios independentes por aba. |
| 20 | Login | Orientação por método de entrada e link de ajuda. |
| 21 | Domínios | Pedido do retorno destacado somente para a conta proprietária. |
| 22 | Domínios | Referência copiável, data de criação e validade distintas. |
| 23 | Domínios | Páginas de 50, busca e teste com 102 registros. |
| 24 | Navegação | Atalhos entre a conta, os pedidos e a seção de domínios. |
| 25 | Painel | Visão privada do cliente separada das estatísticas públicas. |
| 26 | Painel | Gestão restrita com filtros, totais brutos e fila de conferência. |
| 27 | Catálogo | Catálogo e checkout usam os mesmos preços da API. |
| 28 | Catálogo | Inventário das 16 skills e dos dois complementos privados. |
| 29 | Biblioteca | Exemplo comparando prazo retificado, impacto por lote e responsável. |
