import { describe, expect, it } from 'vitest';
import { convertCurl, type TargetClient, type TargetLanguage } from '@curl2spring/core';

const REAL_WORLD_FIXTURES: Array<{ name: string; curl: string }> = [
  { name: 'OpenAI Chat Completions', curl: `curl https://api.openai.com/v1/chat/completions -H "Content-Type: application/json" -H "Authorization: Bearer sk-test" -d '{"model":"gpt-4o","messages":[{"role":"user","content":"Hi"}]}'` },
  { name: 'OpenAI Embeddings', curl: `curl https://api.openai.com/v1/embeddings -H "Authorization: Bearer sk-test" -H "Content-Type: application/json" -d '{"input":"Spring Boot","model":"text-embedding-3-small"}'` },
  { name: 'OpenAI Whisper Transcription', curl: `curl https://api.openai.com/v1/audio/transcriptions -H "Authorization: Bearer sk-test" -F file=@audio.mp3 -F model=whisper-1` },
  { name: 'Anthropic Messages', curl: `curl https://api.anthropic.com/v1/messages -H "x-api-key: sk-ant-test" -H "anthropic-version: 2023-06-01" -H "content-type: application/json" -d '{"model":"claude-3-5-sonnet-20241022","max_tokens":1024,"messages":[{"role":"user","content":"Hello"}]}'` },
  { name: 'Stripe Create Customer', curl: `curl https://api.stripe.com/v1/customers -u sk_test_123: -d email=test@example.com -d name="Jane Doe"` },
  { name: 'Stripe Payment Intent', curl: `curl https://api.stripe.com/v1/payment_intents -u sk_test_123: -d amount=5000 -d currency=usd` },
  { name: 'Stripe Get Charge', curl: `curl https://api.stripe.com/v1/charges/ch_1234567890 -u sk_test_123:` },
  { name: 'Stripe Delete Subscription', curl: `curl -X DELETE https://api.stripe.com/v1/subscriptions/sub_1234567890 -u sk_test_123:` },
  { name: 'GitHub Get User', curl: `curl -H "Accept: application/vnd.github+json" -H "Authorization: Bearer ghp_123" https://api.github.com/users/octocat` },
  { name: 'GitHub Create Issue', curl: `curl -X POST https://api.github.com/repos/spring-projects/spring-boot/issues -H "Authorization: Bearer ghp_123" -H "X-GitHub-Api-Version: 2022-11-28" -d '{"title":"Bug","body":"Details","labels":["bug"]}'` },
  { name: 'GitHub Search Repos', curl: `curl -G https://api.github.com/search/repositories --data-urlencode "q=spring boot" --data-urlencode "sort=stars"` },
  { name: 'GitHub GraphQL', curl: `curl -X POST https://api.github.com/graphql -H "Authorization: Bearer ghp_123" -d '{"query":"{ viewer { login } }"}'` },
  { name: 'Slack Post Message', curl: `curl -X POST https://slack.com/api/chat.postMessage -H "Authorization: Bearer xoxb-123" -H "Content-Type: application/json" -d '{"channel":"C12345","text":"Deploy succeeded"}'` },
  { name: 'Slack List Channels', curl: `curl "https://slack.com/api/conversations.list?types=public_channel&limit=100" -H "Authorization: Bearer xoxb-123"` },
  { name: 'Twilio Send SMS', curl: `curl -X POST https://api.twilio.com/2010-04-01/Accounts/AC123/Messages.json --data-urlencode "To=+15551234567" --data-urlencode "From=+15557654321" --data-urlencode "Body=Hello" -u AC123:auth_tok` },
  { name: 'Jira Create Issue', curl: `curl -X POST https://example.atlassian.net/rest/api/3/issue -u user@example.com:tok -H "Accept: application/json" -H "Content-Type: application/json" -d '{"fields":{"project":{"key":"ENG"},"summary":"Fix NPE","issuetype":{"name":"Bug"}}}'` },
  { name: 'Jira Search JQL', curl: `curl -G https://example.atlassian.net/rest/api/3/search -u user@example.com:tok --data-urlencode "jql=project = ENG"` },
  { name: 'PayPal OAuth Token', curl: `curl -X POST https://api-m.sandbox.paypal.com/v1/oauth2/token -u client:secret -H "Content-Type: application/x-www-form-urlencoded" -d "grant_type=client_credentials"` },
  { name: 'PayPal Create Order', curl: `curl -X POST https://api-m.sandbox.paypal.com/v2/checkout/orders -H "Authorization: Bearer tok" -H "Content-Type: application/json" -d '{"intent":"CAPTURE","purchase_units":[{"amount":{"currency_code":"USD","value":"100.00"}}]}'` },
  { name: 'Discord Send Message', curl: `curl -X POST https://discord.com/api/v10/channels/123456/messages -H "Authorization: Bot tok" -H "Content-Type: application/json" -d '{"content":"Hello Discord!"}'` },
  { name: 'Spotify Search Track', curl: `curl -G "https://api.spotify.com/v1/search" -H "Authorization: Bearer tok" -d "q=remaster" -d "type=track"` },
  { name: 'Datadog Submit Metrics', curl: `curl -X POST https://api.datadoghq.com/api/v2/series -H "DD-API-KEY: key123" -H "Content-Type: application/json" -d '{"series":[{"metric":"app.requests","type":0,"points":[{"timestamp":1700000000,"value":42.5}]}]}'` },
  { name: 'Cloudflare Purge Cache', curl: `curl -X POST https://api.cloudflare.com/client/v4/zones/abc/purge_cache -H "Authorization: Bearer tok" -H "Content-Type: application/json" -d '{"purge_everything":true}'` },
  { name: 'SendGrid Send Mail', curl: `curl -X POST https://api.sendgrid.com/v3/mail/send -H "Authorization: Bearer SG.123" -H "Content-Type: application/json" -d '{"personalizations":[{"to":[{"email":"john@example.com"}]}],"from":{"email":"noreply@example.com"},"subject":"Welcome"}'` },
  { name: 'Notion Query Database', curl: `curl -X POST https://api.notion.com/v1/databases/abc123/query -H "Authorization: Bearer ntn_123" -H "Notion-Version: 2022-06-28" -H "Content-Type: application/json" -d '{"page_size":50}'` },
  { name: 'Elasticsearch Search', curl: `curl -X POST http://localhost:9200/orders/_search -H "Content-Type: application/json" -d '{"query":{"match":{"status":"PAID"}},"size":20}'` },
  { name: 'Elasticsearch Health', curl: `curl -s http://localhost:9200/_cluster/health?pretty=true` },
  { name: 'Shopify Create Product', curl: `curl -X POST https://demo.myshopify.com/admin/api/2024-10/products.json -H "X-Shopify-Access-Token: shpat_123" -H "Content-Type: application/json" -d '{"product":{"title":"Spring Mug","vendor":"Spring"}}'` },
  { name: 'GitLab List Projects', curl: `curl --header "PRIVATE-TOKEN: glpat-123" "https://gitlab.com/api/v4/projects?membership=true&per_page=20"` },
  { name: 'Linear GraphQL', curl: `curl -X POST https://api.linear.app/graphql -H "Authorization: Bearer lin_api_123" -H "Content-Type: application/json" -d '{"query":"{ issues { nodes { id title } } }"}'` },
  { name: 'Vercel List Deployments', curl: `curl -H "Authorization: Bearer v_123" "https://api.vercel.com/v6/deployments?limit=10"` },
  { name: 'Supabase Select Rows', curl: `curl "https://xyz.supabase.co/rest/v1/todos?select=*" -H "apikey: anon_123" -H "Authorization: Bearer anon_123"` },
  { name: 'Auth0 Token Exchange', curl: `curl -X POST https://tenant.auth0.com/oauth/token -H "content-type: application/json" -d '{"client_id":"id","client_secret":"sec","audience":"https://api.example.com","grant_type":"client_credentials"}'` },
  { name: 'Okta List Users', curl: `curl -H "Accept: application/json" -H "Authorization: SSWS tok" "https://dev-123.okta.com/api/v1/users?limit=25"` },
  { name: 'Figma File Info', curl: `curl -H "X-Figma-Token: figd_123" https://api.figma.com/v1/files/FILE_KEY` },
  { name: 'Sentry List Issues', curl: `curl -H "Authorization: Bearer sntrys_123" "https://sentry.io/api/0/organizations/org/issues/"` },
  { name: 'PagerDuty Trigger Event', curl: `curl -X POST https://events.pagerduty.com/v2/enqueue -H "Content-Type: application/json" -d '{"routing_key":"rk","event_action":"trigger","payload":{"summary":"CPU high","severity":"error","source":"prod-1"}}'` },
  { name: 'HubSpot Create Contact', curl: `curl -X POST https://api.hubapi.com/crm/v3/objects/contacts -H "Authorization: Bearer pat-123" -H "Content-Type: application/json" -d '{"properties":{"email":"a@b.com","firstname":"Alice"}}'` },
  { name: 'Zendesk Create Ticket', curl: `curl -X POST https://company.zendesk.com/api/v2/tickets.json -u email@example.com/token:abc -H "Content-Type: application/json" -d '{"ticket":{"subject":"Help","comment":{"body":"Printer jammed"}}}'` },
  { name: 'Mailgun Send Email', curl: `curl -s --user "api:key-123" https://api.mailgun.net/v3/sandbox.mailgun.org/messages -F from="Sender <me@example.com>" -F to="you@example.com" -F subject="Hello" -F text="Testing Mailgun"` },
  { name: 'JSONPlaceholder Create Post', curl: `curl -X POST https://jsonplaceholder.typicode.com/posts -H "Content-type: application/json; charset=UTF-8" -d '{"title":"foo","body":"bar","userId":1}'` },
  { name: 'JSONPlaceholder Patch Post', curl: `curl -X PATCH https://jsonplaceholder.typicode.com/posts/1 -H "Content-Type: application/json" -d '{"title":"updated"}'` },
  { name: 'HttpBin Cookies', curl: `curl -b "flavor=chocolate; size=large" -H "X-Custom: 42" https://httpbin.org/cookies` },
  { name: 'HttpBin Status HEAD', curl: `curl -I -L https://httpbin.org/status/200` },
  { name: 'Spring Actuator Health', curl: `curl -sS -m 5 http://localhost:8080/actuator/health` },
  { name: 'XML SOAP Request', curl: `curl -X POST https://soap.example.com/service -H "Content-Type: text/xml" -H "SOAPAction: GetOrder" -d '<Envelope><Body><GetOrder id="1"/></Body></Envelope>'` },
  { name: 'JSON Using --json Flag', curl: `curl --json '{"name":"widget","price":19.99,"in_stock":true}' https://api.example.com/v1/products` },
  { name: 'PowerShell Multiline Style', curl: "curl.exe -X POST `\n  -H \"Content-Type: application/json\" `\n  -d '{\"ok\":true}' `\n  https://api.example.com/v1/check" },
  { name: 'Windows CMD Caret Style', curl: 'curl -X DELETE ^\r\n  -H "Authorization: Bearer tok" ^\r\n  https://api.example.com/v1/cache/item-1' },
  { name: 'Kubernetes API Pods', curl: `curl -k -H "Authorization: Bearer kube-tok" https://127.0.0.1:6443/api/v1/namespaces/default/pods` },
  { name: 'OAuth2 Password Grant', curl: `curl -X POST https://idp.example.com/oauth2/token --data-urlencode "grant_type=refresh_token" --data-urlencode "refresh_token=rt_123"` },
];

const TARGETS: TargetClient[] = ['rest-client', 'web-client', 'http-exchange'];
const LANGS: TargetLanguage[] = ['java', 'kotlin'];

describe(`real-world cURL fixtures (${REAL_WORLD_FIXTURES.length} APIs)`, () => {
  it('converts every fixture cleanly across all 6 target × language combinations', () => {
    expect(REAL_WORLD_FIXTURES.length).toBeGreaterThanOrEqual(50);

    for (const fixture of REAL_WORLD_FIXTURES) {
      for (const target of TARGETS) {
        for (const language of LANGS) {
          const result = convertCurl(fixture.curl, { target, language });
          const errors = result.diagnostics.filter((d) => d.severity === 'error');
          expect(errors, `${fixture.name} (${target}/${language}) errors`).toEqual([]);
          expect(result.code.trim().length, `${fixture.name} (${target}/${language}) code`).toBeGreaterThan(20);
          if (target === 'rest-client') {
            expect(result.code, `${fixture.name} must not emit .cookie() on RestClient`).not.toContain('.cookie(');
          }
        }
      }
    }
  });
});
