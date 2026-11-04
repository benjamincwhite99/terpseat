import { describe, expect, it } from 'vitest';
import { creditLine, photoQuery, sizedPhotoUrl } from '../src/photos';

describe('photoQuery', () => {
  it.each([
    ['Sweet & Sour Orange Chicken', 'orange chicken'],
    ["Grandma's Baked Macaroni and Cheese", 'mac and cheese'],
    ['The Royale Burger with Cheese', 'burger cheese'],
    ['Pan Crust Buffalo Shrimp Pizza', 'buffalo shrimp pizza'],
    ['Al Pastor Pork Street Taco', 'street taco'],
    ['New England Clam Chowder', 'clam chowder'],
    ['Chicken Teryaki Fried Rice', 'fried rice'],
    ['Pancakes Chocolate Chips', 'pancakes chocolate chips'],
    ['Cheeseburger with American Cheese', 'cheeseburger'],
  ])('%s → %s', (name, q) => expect(photoQuery(name)).toBe(q));
});

describe('sizedPhotoUrl', () => {
  it('requests 640px from Flickr', () => {
    expect(sizedPhotoUrl('https://live.staticflickr.com/65535/52403614296_fbb96b337e_b.jpg')).toBe(
      'https://live.staticflickr.com/65535/52403614296_fbb96b337e_z.jpg',
    );
  });
  it('requests a Wikimedia thumbnail', () => {
    expect(sizedPhotoUrl('https://upload.wikimedia.org/wikipedia/commons/a/ab/Pizza.jpg')).toBe(
      'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Pizza.jpg/640px-Pizza.jpg',
    );
  });
  it('requests 320px thumbnails from Flickr', () => {
    expect(sizedPhotoUrl('https://live.staticflickr.com/65535/52403614296_fbb96b337e_b.jpg', 320)).toMatch(/_n\.jpg$/);
  });
  it('leaves other hosts alone', () => {
    expect(sizedPhotoUrl('https://example.com/x.jpg')).toBe('https://example.com/x.jpg');
  });
});

describe('creditLine', () => {
  it('formats CC credits', () => {
    expect(creditLine({ creator: 'jeffreyw', license: 'by', license_version: '2.0' })).toBe('Photo: jeffreyw · CC BY 2.0');
    expect(creditLine({ creator: 'x', license: 'cc0' })).toBe('Photo: x · CC0');
  });
});
