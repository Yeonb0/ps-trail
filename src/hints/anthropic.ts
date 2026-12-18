import type { HintProvider } from './service'

export const DefaultAnthropicModel = 'claude-sonnet-5-5'

// Anthropic Messages API. 키는 SecretStorage에서만 꺼내 쓴다
export function anthropicProvider(apiKey: string, model = DefaultAnthropicModel, fetchImpl: typeof fetch = fetch): HintProvider {
  return {
    id: `anthropic:${model}`,
    async complete(prompt, signal) {
      const response = await fetchImpl('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        signal,
        headers: {
          'content-type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model,
          max_tokens: 800,
          system: prompt.system,
          messages: [{ role: 'user', content: prompt.user }],
        }),
      })
      if (!response.ok) {
        const detail = await response.text().catch(() => '')
        throw new Error(`Anthropic API 오류 : HTTP ${response.status} ${detail.slice(0, 200)}`)
      }
      const body = await response.json() as { content?: { type: string, text?: string }[] }
      return (body.content ?? []).filter((part) => part.type === 'text').map((part) => part.text ?? '').join('')
    },
  }
}
