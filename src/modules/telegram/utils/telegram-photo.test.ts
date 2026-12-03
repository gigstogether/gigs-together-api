import type { TGPhotoSize } from '../telegram-bot-client/types/message.types';
import { getBiggestTgPhotoFileId } from './telegram-photo';

describe('getBiggestTgPhotoFileId', () => {
  it('should return undefined when the photo input is undefined', () => {
    expect(getBiggestTgPhotoFileId(undefined)).toBeUndefined();
  });

  it('should return undefined when the photo array is empty', () => {
    expect(getBiggestTgPhotoFileId([])).toBeUndefined();
  });

  it('should select the largest photo when file_size values are available', () => {
    const photos: TGPhotoSize[] = [
      {
        file_id:
          'AgACAgQAAxkDAAM4aW_U_6fRFWGezC47Pkht0eY4El0AAg4Maxt-mIVTHmLGnVLTwZYBAAMCAANzAAM4BA',
        file_unique_id: 'AQADDgxrG36YhVN4',
        file_size: 1765,
        width: 90,
        height: 90,
      },
      {
        file_id:
          'AgACAgQAAxkDAAM4aW_U_6fRFWGezC47Pkht0eY4El0AAg4Maxt-mIVTHmLGnVLTwZYBAAMCAANtAAM4BA',
        file_unique_id: 'AQADDgxrG36YhVNy',
        file_size: 15853,
        width: 236,
        height: 236,
      },
    ];

    expect(getBiggestTgPhotoFileId(photos)).toBe(photos[1].file_id);
  });

  it('should select by pixel area when file_size is missing', () => {
    const photos: TGPhotoSize[] = [
      {
        file_id: 'small',
        file_unique_id: 'u1',
        width: 100,
        height: 100,
      },
      {
        file_id: 'big',
        file_unique_id: 'u2',
        width: 200,
        height: 150,
      },
    ];

    expect(getBiggestTgPhotoFileId(photos)).toBe('big');
  });

  it('should prefer a photo with file_size when other photos omit file_size', () => {
    const photos: TGPhotoSize[] = [
      {
        file_id: 'no-size-but-huge-area',
        file_unique_id: 'u1',
        width: 4000,
        height: 4000,
      },
      {
        file_id: 'has-size',
        file_unique_id: 'u2',
        file_size: 1,
        width: 10,
        height: 10,
      },
    ];

    expect(getBiggestTgPhotoFileId(photos)).toBe('has-size');
  });
});
