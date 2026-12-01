import type { UpsertTranslationRecordInput } from '@modules/translation/translation.service';
import type {
  V1AdminTranslationPutParamsDto,
  V1AdminTranslationPutBodyDto,
} from './types/requests/v1-admin-translation-put-request';

interface MapV1AdminTranslationPutRequestParams {
  path: V1AdminTranslationPutParamsDto;
  body: V1AdminTranslationPutBodyDto;
}

export function mapV1AdminTranslationPutRequest(
  params: MapV1AdminTranslationPutRequestParams,
): UpsertTranslationRecordInput {
  return {
    namespace: params.path.namespace,
    locale: params.path.locale,
    key: params.path.key,
    value: params.body.value,
    format: params.body.format,
    kind: params.body.kind,
    isActive: params.body.isActive,
  };
}
