# Time to Go

Aplicação web em React com Material UI para buscar endereços, calcular rotas com trânsito e salvar os trajetos no navegador.

## Executar localmente

1. Instale Node.js e npm.
2. Crie um token público (`pk...`) no painel Mapbox com apenas os escopos públicos necessários para mapas, busca e rotas.
3. Restrinja esse token a `localhost` para desenvolvimento e aos domínios de publicação em produção. Use um token separado para cada ambiente.
4. Copie `.env.example` para `.env.local` e preencha `VITE_MAPBOX_ACCESS_TOKEN`.
5. Execute `npm install` e `npm run dev`.

O token público precisa ser enviado ao navegador e poderá ser visto por quem acessar o site. As restrições de domínio e escopo limitam o uso, mas não tornam o token secreto. Nunca use um token secreto (`sk...`) no frontend. O arquivo `.env.local` é ignorado pelo Git; o arquivo `.env.example` não contém credenciais.

## Publicação

Configure `VITE_MAPBOX_ACCESS_TOKEN` como variável de ambiente de build no provedor de hospedagem e autorize o domínio de produção nas restrições do token no painel Mapbox. O projeto pode ser hospedado como site estático; `npm run build` gera os arquivos em `dist/`.

## Funcionalidades

- Mapa Mapbox centralizado inicialmente em Fortaleza.
- Busca de endereços no Brasil com autocomplete da Geocoding API v6 e rotas para o perfil de direção com trânsito.
- Métricas de distância, duração estimada e velocidade média.
- Rotas de exemplo, histórico local, compartilhamento por link e tema claro/escuro.

O histórico guarda somente os textos informados para origem e destino e a data da busca. Coordenadas e geometrias de resultados do Mapbox são mantidas apenas durante a sessão atual. A Geocoding API é usada para atender buscas no Brasil; o Search Box API não oferece cobertura brasileira na documentação consultada. [Cobertura e regras do Search Box](https://docs.mapbox.com/api/search/search-box/) · [Armazenamento de resultados de geocodificação](https://docs.mapbox.com/api/search/geocoding/)
