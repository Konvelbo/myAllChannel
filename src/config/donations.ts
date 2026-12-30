export interface CryptoWalletOption {
  id: string
  symbol: string
  name: string
  network: string
  address: string
  note: string
}

/**
 * Adresses publiques de réception (uniquement les réseaux configurés s'affichent dans l'app).
 */
export const CRYPTO_DONATION_WALLETS: CryptoWalletOption[] = [
  {
    id: 'usdt-trc20',
    symbol: 'USDT',
    name: 'Tether USD',
    network: 'TRON (TRC-20)',
    address: 'TBzaYAsk8ezThgb3HAqEjWewtjTKBp7VCV',
    note: 'Envoyer uniquement des USDT sur le réseau TRON (TRC-20).',
  },
  {
    id: 'btc',
    symbol: 'BTC',
    name: 'Bitcoin',
    network: 'Bitcoin Mainnet',
    address: 'bc1qkpthhj7xa9x47wz6m7nq028dypqgavs4laumm2',
    note: 'Envoyer uniquement des BTC sur le réseau Bitcoin principal.',
  },
  {
    id: 'eth',
    symbol: 'ETH',
    name: 'Ethereum',
    network: 'Ethereum (ERC-20)',
    address: '0x3140F266F7Cd85212490fD58D2F1076780a30EA1',
    note: 'Envoyer uniquement des ETH ou tokens ERC-20 sur le réseau Ethereum.',
  },
]
