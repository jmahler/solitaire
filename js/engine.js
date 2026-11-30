const SUITS = [
  { id: 'spades', symbol: '♠', color: 'black' },
  { id: 'hearts', symbol: '♥', color: 'red' },
  { id: 'clubs', symbol: '♣', color: 'black' },
  { id: 'diamonds', symbol: '♦', color: 'red' }
];

const RANKS = [
  { value: 1, label: 'A' }, { value: 2, label: '2' }, { value: 3, label: '3' },
  { value: 4, label: '4' }, { value: 5, label: '5' }, { value: 6, label: '6' },
  { value: 7, label: '7' }, { value: 8, label: '8' }, { value: 9, label: '9' },
  { value: 10, label: '10' }, { value: 11, label: 'J' }, { value: 12, label: 'Q' },
  { value: 13, label: 'K' }
];

export function createDeck() {
  const deck = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({
        id: `${rank.label}-${suit.id}`,
        suit: suit.id,
        symbol: suit.symbol,
        color: suit.color,
        value: rank.value,
        label: rank.label,
        faceUp: false
      });
    }
  }
  // Fisher-Yates shuffle
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

export class GameEngine {
  constructor() {
    this.variant = null;
    this.config = {};
    this.state = null;
    this.history = [];
    this.moves = 0;
  }

  start(variant, config = {}) {
    this.variant = variant;
    this.config = { ...variant.defaultConfig, ...config };
    const deck = variant.createCustomDeck
      ? variant.createCustomDeck(this.config)
      : createDeck();
    this.state = variant.setup(deck, this.config);
    this.history = [];
    this.moves = 0;
  }

  saveSnapshot() {
    this.history.push(structuredClone(this.state));
  }

  undo() {
    if (this.history.length === 0) return [];
    this.state = this.history.pop();
    this.moves++;
    return [];
  }

  findHint(skipCount = 0) {
    const piles = Object.values(this.state.piles);
    const candidates = [];

    for (const fromPile of piles) {
      if (fromPile.type === 'stock' || fromPile.type === 'foundation') continue;
      for (let i = 0; i < fromPile.cards.length; i++) {
        if (!this.variant.canPickUp(fromPile, i, this.state)) continue;
        const movingCards = fromPile.cards.slice(i);

        let seenEmptyCell = false;
        let seenEmptyTableau = false;

        for (const toPile of piles) {
          if (fromPile.id === toPile.id || toPile.type === 'stock') continue;
          if (fromPile.type === 'cell' && toPile.type === 'cell') continue;
          if (toPile.type === 'cell' && seenEmptyCell) continue;
          if (toPile.type === 'tableau' && toPile.cards.length === 0 && seenEmptyTableau) continue;
          if (
            this.variant.id === 'pyramid' &&
            toPile.type !== 'foundation' &&
            fromPile.id > toPile.id
          ) {
            continue;
          }
          if (!this.variant.canDrop(movingCards, toPile, this.state, this.config)) continue;

          if (toPile.type === 'cell') seenEmptyCell = true;
          if (toPile.type === 'tableau' && toPile.cards.length === 0) seenEmptyTableau = true;

          let score = 0;
          if (
            toPile.type === 'foundation' ||
            toPile.type === 'waste' ||
            toPile.type === 'pyramid'
          ) {
            score = 100;
          } else if (toPile.type === 'tableau' && toPile.cards.length > 0) {
            const cardBelow = i > 0 ? fromPile.cards[i - 1] : null;
            const uncoversFaceDown = cardBelow && !cardBelow.faceUp;
            const freesColumn = i === 0 && fromPile.type === 'tableau';
            const fromCellOrWaste = fromPile.type === 'cell' || fromPile.type === 'waste';

            if (uncoversFaceDown || freesColumn || fromCellOrWaste) {
              score = 60;
              if (fromPile.type === 'cell') score += 15;
              if (i === 0) score += 15;
            } else if (cardBelow && cardBelow.value === toPile.cards[toPile.cards.length - 1].value) {
              // Lateral move onto an identical rank (e.g., 3♣ off 4♥ onto 4♦)
              score = -30;
            } else {
              // Exposes a different face-up card underneath (may unlock a foundation or chain)
              score = 15;
            }
          } else if (toPile.type === 'tableau' && toPile.cards.length === 0) {
            score = i === 0 && fromPile.type === 'tableau' ? -50 : 25;
          } else if (toPile.type === 'cell') {
            score = 10;
          }

          if (i > 0 && !fromPile.cards[i - 1].faceUp) {
            score += 40;
          }

          candidates.push({
            fromPileId: fromPile.id,
            cardIndex: i,
            toPileId: toPile.id,
            score
          });
        }
      }
    }

    // Add Stock click as a candidate if available
    const stock = this.state.piles.stock;
    if (stock && this.variant.onStockClick) {
      const canRedeal =
        stock.cards.length === 0 &&
        (this.state.piles.waste?.cards.length || 0) > 0 &&
        (this.variant.id === 'klondike' ||
          (this.variant.id === 'pyramid' &&
            this.state.redealsUsed < Number(this.config.maxRedeals ?? 2)));

      const canClickStock =
        (stock.cards.length > 0 &&
          (this.variant.id !== 'spider' ||
            !this.state.layout.tableau.some(id => this.state.piles[id].cards.length === 0))) ||
        canRedeal;

      if (canClickStock) {
        candidates.push({ fromPileId: 'stock', cardIndex: -1, toPileId: null, score: 20 });
      }
    }

    if (candidates.length === 0) return null;

    // Sort highest-value moves first, excluding negative empty-to-empty shuffles unless nothing else exists
    const productive = candidates.filter(c => c.score > 0);
    const pool = productive.length > 0 ? productive : candidates;
    pool.sort((a, b) => b.score - a.score);

    return pool[skipCount % pool.length];
  }

  hasLegalMoves() {
    return this.findHint() !== null;
  }

  moveCards(fromPileId, cardIndex, toPileId) {
    if (fromPileId === toPileId) return null;
    const fromPile = this.state.piles[fromPileId];
    const toPile = this.state.piles[toPileId];
    if (!fromPile || !toPile) return null;

    if (!this.variant.canPickUp(fromPile, cardIndex, this.state)) return null;
    const movingCards = fromPile.cards.slice(cardIndex);
    if (!this.variant.canDrop(movingCards, toPile, this.state, this.config)) return null;

    this.saveSnapshot();

    if (
      this.variant.id === 'pyramid' &&
      (toPile.type === 'pyramid' || toPile.type === 'waste')
    ) {
      const matchedCard = toPile.cards.pop();
      fromPile.cards.splice(cardIndex);
      this.state.piles.foundation.cards.push(...movingCards, matchedCard);
      this.moves++;
      return [movingCards[0].id, matchedCard.id];
    }

    fromPile.cards.splice(cardIndex);
    toPile.cards.push(...movingCards);

    // Auto-flip newly exposed top card in tableau
    if (fromPile.type === 'tableau' && fromPile.cards.length > 0) {
      fromPile.cards[fromPile.cards.length - 1].faceUp = true;
    }

    if (this.variant.onAfterMove) {
      this.variant.onAfterMove(this.state);
    }

    this.moves++;
    return movingCards.map(c => c.id);
  }

  handleStockClick() {
    if (!this.variant.onStockClick) return null;
    this.saveSnapshot();
    const movedIds = this.variant.onStockClick(this.state, this.config);
    if (!movedIds) {
      this.history.pop();
      return null;
    }
    this.moves++;
    return movedIds;
  }

  autoMoveToFoundation(fromPileId, cardIndex) {
    const fromPile = this.state.piles[fromPileId];
    if (!fromPile || cardIndex !== fromPile.cards.length - 1) return null;

    const targetIds = Object.keys(this.state.piles).filter(id => {
      const type = this.state.piles[id].type;
      return type === 'foundation' || (type === 'waste' && fromPile.type === 'tableau');
    });

    for (const targetId of targetIds) {
      const moved = this.moveCards(fromPileId, cardIndex, targetId);
      if (moved) return moved;
    }
    return null;
  }

  isWon() {
    return this.variant.isWon(this.state);
  }

  canAutoComplete() {
    if (this.variant.isWon(this.state) || this.variant.id === 'pyramid') return false;

    const piles = Object.values(this.state.piles);
    const foundations = piles.filter(p => p.type === 'foundation');
    if (foundations.length === 0) return false;

    let hasRemainingCards = false;

    for (const pile of piles) {
      if ((pile.type === 'stock' || pile.type === 'waste') && pile.cards.length > 0) {
        return false;
      }
      if (pile.type === 'cell' && pile.cards.length > 0) {
        hasRemainingCards = true;
      }
      if (pile.type === 'tableau' && pile.cards.length > 0) {
        hasRemainingCards = true;
        for (let i = 0; i < pile.cards.length; i++) {
          if (!pile.cards[i].faceUp) return false;
          if (i > 0 && pile.cards[i].value > pile.cards[i - 1].value) {
            return false;
          }
        }
      }
    }

    return hasRemainingCards;
  }

  moveNextToFoundation() {
    for (const pile of Object.values(this.state.piles)) {
      if (pile.type === 'foundation' || pile.type === 'stock' || pile.cards.length === 0) {
        continue;
      }
      const moved = this.autoMoveToFoundation(pile.id, pile.cards.length - 1);
      if (moved) return moved;
    }
    return null;
  }
}
