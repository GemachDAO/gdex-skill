import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { getSdk, handleToolCall } from '../sdk.js';

export function registerPerpReadTools(server: McpServer): void {
  server.tool(
    'get_account_state',
    'Get full HyperLiquid account state across the main perp dex and every builder dex (xyz:NVDA etc.): positions, ' +
      'margin, balance, and the amount withdrawable from the main dex. No auth required.',
    {
      walletAddress: z.string().describe('Wallet address to query'),
    },
    async ({ walletAddress }) => handleToolCall(async () => {
      const sdk = getSdk();
      return sdk.getHlAccountState(walletAddress);
    }),
  );

  server.tool(
    'get_perp_positions',
    'Get all open perpetual positions for a wallet on HyperLiquid, builder dexes (xyz:NVDA etc.) included. No auth required.',
    {
      walletAddress: z.string().describe('Wallet address to query'),
      coin: z.string().optional().describe("Optional filter to one market, e.g. 'BTC' or 'xyz:NVDA'"),
    },
    async (params) => handleToolCall(async () => {
      const sdk = getSdk();
      return sdk.getPerpPositions(params);
    }),
  );

  server.tool(
    'get_mark_price',
    "Get the current MARK price (HyperLiquid markPx, not the order-book mid) for a perp market. Builder-DEX " +
      "markets as 'dex:ASSET', e.g. 'xyz:NVDA'. Returns 0 for an unlisted market. No auth required.",
    {
      coin: z.string().describe("Asset symbol, e.g. 'BTC', 'ETH', 'xyz:NVDA'"),
    },
    async ({ coin }) => handleToolCall(async () => {
      const sdk = getSdk();
      const price = await sdk.getHlMarkPrice(coin);
      return { coin, markPrice: price };
    }),
  );

  server.tool(
    'get_all_mid_prices',
    'Get all current mid prices across all HyperLiquid assets. No auth required.',
    {},
    async () => handleToolCall(async () => {
      const sdk = getSdk();
      return sdk.getHlAllMids();
    }),
  );

  server.tool(
    'get_usdc_balance',
    'Get USDC balance on HyperLiquid for a wallet. No auth required.',
    {
      walletAddress: z.string().describe('Wallet address to query'),
    },
    async ({ walletAddress }) => handleToolCall(async () => {
      const sdk = getSdk();
      const balance = await sdk.getHlUsdcBalance(walletAddress);
      return { walletAddress, usdcBalance: balance };
    }),
  );

  server.tool(
    'get_hl_open_orders',
    'Get all open orders on HyperLiquid for a wallet. No auth required.',
    {
      walletAddress: z.string().describe('Wallet address to query'),
    },
    async ({ walletAddress }) => handleToolCall(async () => {
      const sdk = getSdk();
      return sdk.getHlOpenOrders(walletAddress);
    }),
  );

  server.tool(
    'get_hl_trade_history',
    'Get trade history on HyperLiquid for a wallet. No auth required.',
    {
      walletAddress: z.string().describe('Wallet address to query'),
    },
    async ({ walletAddress }) => handleToolCall(async () => {
      const sdk = getSdk();
      return sdk.getHlTradeHistory(walletAddress);
    }),
  );

  server.tool(
    'get_hl_spot_state',
    'Get HyperLiquid spot trading state for a wallet. No auth required.',
    {
      walletAddress: z.string().describe('Wallet address to query'),
    },
    async ({ walletAddress }) => handleToolCall(async () => {
      const sdk = getSdk();
      return sdk.getHlSpotState(walletAddress);
    }),
  );

  server.tool(
    'get_trader_leverage',
    'Get the active leverage setting a trader uses for a specific coin on HyperLiquid.',
    {
      traderWallet: z.string().describe('Trader wallet address'),
      coin: z.string().describe('Asset symbol'),
    },
    async ({ traderWallet, coin }) => handleToolCall(async () => {
      const sdk = getSdk();
      const leverage = await sdk.getHlTraderLeverageContext(traderWallet, coin);
      return { traderWallet, coin, leverage };
    }),
  );
}
