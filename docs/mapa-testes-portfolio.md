# Mapa de testes do portfólio

Esta revisão cobre 24 páginas do site. A varredura no Chrome usou larguras de 320, 390 e 1366 pixels, com emulação de celular nas duas menores. A verificação de links incluiu 301 referências no HTML. Foram conferidos os destinos internos e as âncoras. Links para terceiros não foram todos abertos.

| Área | Evidência e resultado |
| --- | --- |
| Início | Os 16 exemplos do catálogo abriram com o link da skill correspondente. A limpeza dos filtros fica acessível mesmo com resultados e a paginação mantém o item visível ao trocar de largura. |
| Conta | Testes locais de cadastro, confirmação, login, saída e recuperação de senha com banco temporário e e-mail simulado. Conferidos ZIP e TXT das 16 skills essenciais. Testados a reconexão e o encerramento de sessão por outra aba. |
| Domínios | Busca, seleção, validade, troca de conta e recuperação de falha em testes locais. A compra foi simulada. |
| Painel | Dados reais para 7, 30, 90 e 365 dias. Teste local de resposta atrasada e falha de rede. A troca de período agora descarta a consulta anterior e permite tentar novamente. |
| Laboratório e notícias | Consulta pública de perfil e pesquisa de notícias no Chrome. Resposta intermitente na busca de notícias. Teste local da recuperação após falha com o mesmo assunto. |
| Currículo web, Kotlin e app | Verificação de abertura, API de perfil, integridade do APK e cache offline do app web após a primeira visita. Sem instalação física do APK. |
| Estúdio, Aura e Sola | Controles de logo, exportação de cinco imagens e quatro vídeos MP4. Os quatro vídeos têm áudio AAC com sinal medido e duração próxima de 8 segundos. |
| Empresas, serviços e trajetória | Verificação de carregamento e largura da página de empresas, três serviços e oito experiências profissionais. Conferidos os dados de carreira e as logos referenciadas pelo teste público. |

## Como repetir

Na raiz do repositório, use Python com Playwright e Chrome instalado para os testes de navegador.

- `npm run check` verifica sintaxe, dados e referências locais.
- `python scripts/check-portfolio.py` abre um servidor temporário e testa catálogo, notícias, painel, conta e abertura offline com respostas simuladas.
- `python scripts/check-domains.py` testa busca, recuperação de conexão, pedidos e troca de sessão em duas abas com dados fictícios.
- `python scripts/check-live.py` verifica a versão pública, incluindo perfil, notícias, trajetória e download do APK.
- Em cada pasta Python de domínios, estatísticas e tendências, rode `python -m unittest` com as dependências do respectivo serviço. Foram aprovados 46, 9 e 8 testes, respectivamente.

## Limites

O teste não realizou compras, registro de domínio, envio real de e-mail ou novo login pelo Google. A autenticação externa, a entrega de mensagens e a liquidação de pagamentos não foram validadas de ponta a ponta. A disponibilidade da fonte de notícias depende de um serviço externo.
