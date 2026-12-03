// TC-076（NFR-063、YGO-131）: C1 の部品のテストの道具。*.test.tsx が jsdom で動き、React の部品を描いて
// Testing Library で読め、差し替えた fetch で動かせ、外への接続は失敗のまま。
// 使う部品はこのファイルの中の小さなものだけで、画面（src/client/）は作らない。
import net from 'node:net';
import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

function Nameplate() {
  const [name, setName] = useState<string | null>(null);
  async function load() {
    const res = await fetch('/api/v1/me');
    const body = (await res.json()) as { nickname: string };
    setName(body.nickname);
  }
  return (
    <div>
      <img src="data:," alt="表札" />
      <button type="button" onClick={() => void load()}>
        読む
      </button>
      {name !== null && <p>{name}</p>}
    </div>
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('TC-076 C1 の部品のテストの道具', () => {
  it('TC-076 jsdom の中で React の部品を描き、Testing Library で役割と名前から読める', () => {
    expect(typeof window.document.createElement).toBe('function');
    render(<Nameplate />);
    expect(screen.getByRole('img', { name: '表札' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '読む' })).toBeTruthy();
  });

  it('TC-076 差し替えた fetch の答えで部品を動かせる', async () => {
    const fake = vi.fn(
      async (_input: string) =>
        new Response(JSON.stringify({ nickname: 'テスト住民' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
    );
    vi.stubGlobal('fetch', fake);
    const user = userEvent.setup();
    render(<Nameplate />);
    await user.click(screen.getByRole('button', { name: '読む' }));
    expect(await screen.findByText('テスト住民')).toBeTruthy();
    expect(fake).toHaveBeenCalledTimes(1);
    expect(fake.mock.calls[0]?.[0]).toBe('/api/v1/me');
  });

  it('TC-076 jsdom の環境でも外への接続は失敗する（test/setup.ts の守り）', () => {
    expect(() => net.connect({ host: 'example.invalid', port: 443 })).toThrow(
      'テストの中から外への接続は許していない',
    );
  });
});
