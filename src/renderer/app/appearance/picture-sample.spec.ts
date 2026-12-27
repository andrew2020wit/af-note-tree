import { createPictureSample } from './picture-sample';

describe('createPictureSample', () => {
  it('averages the pixels according to their opacity', () => {
    const { averageColor, partColors } = createPictureSample([
      ...[255, 0, 0, 255],
      ...[0, 0, 255, 255],
      ...[0, 255, 0, 0],
      ...[0, 0, 0, 0],
    ]);

    expect(averageColor).toBe('#80008080');
    expect(partColors).toEqual(['#ff0000ff', '#0000ffff', '#00ff0000', '#00000000']);
  });

  it('has no color when everything is transparent', () => {
    expect(createPictureSample([255, 255, 255, 0]).averageColor).toBe('#00000000');
  });
});
