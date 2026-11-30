function isPyramidUncovered(state, row, col) {
  if (row === 6) return true;
  const leftChild = state.piles[`p-${row + 1}-${col}`];
  const rightChild = state.piles[`p-${row + 1}-${col + 1}`];
  return leftChild.cards.length === 0 && rightChild.cards.length === 0;
}

export const Pyramid = {
  id: 'pyramid',
  name: 'Pyramid',
  defaultConfig: { maxRedeals: 2 },
  options: [
    {
      key: 'maxRedeals',
      label: 'Passes',
      choices: [
        { value: 0, label: '1 Pass (Strict)' },
        { value: 2, label: '3 Passes' },
        { value: 99, label: 'Unlimited' }
      ]
    }
  ],

  setup(deck) {
    const piles = {
      stock: { id: 'stock', type: 'stock', label: 'Stock', cards: [] },
      waste: { id: 'waste', type: 'waste', label: '', cards: [] },
      foundation: { id: 'foundation', type: 'foundation', label: '13', cards: [] }
    };

    const pyramidIds = [];
    for (let row = 0; row < 7; row++) {
      for (let col = 0; col <= row; col++) {
        const id = `p-${row}-${col}`;
        const card = deck.pop();
        card.faceUp = true;
        piles[id] = { id, type: 'pyramid', row, col, label: '', cards: [card] };
        pyramidIds.push(id);
      }
    }

    while (deck.length > 0) {
      const card = deck.pop();
      card.faceUp = false;
      piles.stock.cards.push(card);
    }

    return {
      redealsUsed: 0,
      layout: {
        top: ['stock', 'waste', null, null, null, null, 'foundation'],
        pyramid: pyramidIds
      },
      piles
    };
  },

  canPickUp(pile, cardIndex, state) {
    if (pile.cards.length === 0 || cardIndex !== pile.cards.length - 1) return false;
    if (pile.type === 'waste') return true;
    if (pile.type === 'pyramid') return isPyramidUncovered(state, pile.row, pile.col);
    return false;
  },

  canDrop(movingCards, targetPile, state) {
    if (movingCards.length !== 1) return false;
    const leadCard = movingCards[0];

    // Kings (13) can be dropped directly onto the foundation pile
    if (targetPile.type === 'foundation') {
      return leadCard.value === 13;
    }

    // Two exposed cards summing to 13
    if (targetPile.type === 'pyramid' || targetPile.type === 'waste') {
      if (!this.canPickUp(targetPile, targetPile.cards.length - 1, state)) return false;
      const targetCard = targetPile.cards[targetPile.cards.length - 1];
      return leadCard.value + targetCard.value === 13;
    }

    return false;
  },

  onStockClick(state, config = {}) {
    const { stock, waste } = state.piles;
    if (stock.cards.length > 0) {
      const card = stock.cards.pop();
      card.faceUp = true;
      waste.cards.push(card);
      return [card.id];
    }

    const maxRedeals = Number(config.maxRedeals ?? 2);
    if (waste.cards.length > 0 && state.redealsUsed < maxRedeals) {
      while (waste.cards.length > 0) {
        const card = waste.cards.pop();
        card.faceUp = false;
        stock.cards.push(card);
      }
      state.redealsUsed++;
      return [];
    }

    return null;
  },

  isWon(state) {
    return state.layout.pyramid.every(id => state.piles[id].cards.length === 0);
  }
};
