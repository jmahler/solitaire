export const Golf = {
  id: 'golf',
  name: 'Golf',
  defaultConfig: { wrapKings: false },
  options: [
    {
      key: 'kingRule',
      label: 'Kings',
      choices: [
        { value: 'no-wrap', label: 'No Wrap (K-Q)' },
        { value: 'wrap', label: 'Wrap K ↔ A' }
      ]
    }
  ],

  setup(deck, config = {}) {
    const piles = {
      stock: { id: 'stock', type: 'stock', label: 'Stock', cards: [] },
      waste: { id: 'waste', type: 'waste', label: '', cards: [] }
    };

    // 7 tableau columns of 5 face-up cards each (35 cards)
    for (let col = 0; col < 7; col++) {
      const cards = [];
      for (let row = 0; row < 5; row++) {
        const card = deck.pop();
        card.faceUp = true;
        cards.push(card);
      }
      piles[`t-${col}`] = { id: `t-${col}`, type: 'tableau', label: '', cards };
    }

    // Deal 1 starter card face-up to waste so there is an immediate target
    const starter = deck.pop();
    starter.faceUp = true;
    piles.waste.cards.push(starter);

    // Remaining 16 cards go face-down into the stock
    while (deck.length > 0) {
      const card = deck.pop();
      card.faceUp = false;
      piles.stock.cards.push(card);
    }

    return {
      layout: {
        top: ['stock', 'waste', null, null, null, null, null],
        tableau: ['t-0', 't-1', 't-2', 't-3', 't-4', 't-5', 't-6']
      },
      piles
    };
  },

  canPickUp(pile, cardIndex) {
    if (pile.type !== 'tableau') return false;
    // Only the exposed bottom card of a column can be picked up
    return cardIndex === pile.cards.length - 1;
  },

  canDrop(movingCards, targetPile, state, config = {}) {
    if (movingCards.length !== 1) return false;
    if (targetPile.type !== 'waste' || targetPile.cards.length === 0) return false;

    const leadCard = movingCards[0];
    const wasteTop = targetPile.cards[targetPile.cards.length - 1];
    const diff = Math.abs(leadCard.value - wasteTop.value);

    if (diff === 1) return true;
    if (config.kingRule === 'wrap' && diff === 12) return true;
    return false;
  },

  onStockClick(state) {
    const { stock, waste } = state.piles;
    if (stock.cards.length === 0) return null;

    const card = stock.cards.pop();
    card.faceUp = true;
    waste.cards.push(card);

    return [card.id];
  },

  isWon(state) {
    return state.layout.tableau.every(
      id => state.piles[id].cards.length === 0
    );
  }
};
