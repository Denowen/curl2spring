export interface CurlExample {
  id: string;
  label: string;
  curl: string;
}

export const CURL_EXAMPLES: CurlExample[] = [
  {
    id: 'openai',
    label: 'OpenAI Chat',
    curl: `curl https://api.openai.com/v1/chat/completions \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer sk-proj-example-key-12345" \\
  -d '{
    "model": "gpt-4o-mini",
    "temperature": 0.7,
    "max_tokens": 256,
    "messages": [
      { "role": "system", "content": "You are a helpful Spring Boot assistant." },
      { "role": "user", "content": "Compare RestClient vs WebClient briefly." }
    ]
  }'`,
  },
  {
    id: 'stripe',
    label: 'Stripe Payment',
    curl: `curl https://api.stripe.com/v1/payment_intents \\
  -u sk_test_51ExampleKey: \\
  -d amount=2000 \\
  -d currency=usd \\
  -d "automatic_payment_methods[enabled]=true" \\
  -d "description=Spring Boot Pro License"`,
  },
  {
    id: 'github',
    label: 'GitHub Issue',
    curl: `curl -X POST https://api.github.com/repos/spring-projects/spring-boot/issues \\
  -H "Accept: application/vnd.github+json" \\
  -H "Authorization: Bearer ghp_exampleToken123" \\
  -H "X-GitHub-Api-Version: 2022-11-28" \\
  -d '{
    "title": "Add example for RestClient with @HttpExchange",
    "body": "Would love a concise sample in the reference docs.",
    "labels": ["type: documentation"]
  }'`,
  },
  {
    id: 'multipart',
    label: 'Multipart Upload',
    curl: `curl -X POST https://api.example.com/v1/documents \\
  -H "Authorization: Bearer tok_example_999" \\
  -F "file=@./invoice.pdf;type=application/pdf" \\
  -F "category=finance" \\
  -F "notify=true"`,
  },
  {
    id: 'oauth-form',
    label: 'OAuth2 Form',
    curl: `curl -X POST https://auth.example.com/oauth/token \\
  -H "Content-Type: application/x-www-form-urlencoded" \\
  --data-urlencode "grant_type=client_credentials" \\
  --data-urlencode "client_id=my-spring-service" \\
  --data-urlencode "client_secret=super-secret-value" \\
  --data-urlencode "scope=read:orders write:orders"`,
  },
  {
    id: 'basic-query',
    label: 'Basic Auth + Query',
    curl: `curl -G "https://api.example.com/v2/orders" \\
  -u "svc_user:s3cr3tPass" \\
  -H "Accept: application/json" \\
  -b "session_id=abc123; theme=dark" \\
  --data-urlencode "status=shipped" \\
  --data-urlencode "limit=25" \\
  --data-urlencode "tag=priority" \\
  --data-urlencode "tag=vip"`,
  },
  {
    id: 'graphql',
    label: 'GraphQL',
    curl: `curl -X POST https://api.github.com/graphql \\
  -H "Authorization: Bearer ghp_exampleToken123" \\
  -H "Content-Type: application/json" \\
  -d '{
    "query": "query($login: String!) { user(login: $login) { name publicRepos: repositories { totalCount } } }",
    "variables": {
      "login": "spring-projects"
    }
  }'`,
  },
];
