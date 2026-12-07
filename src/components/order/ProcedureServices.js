import React, { useEffect, useState } from 'react';
import { View, Text, Image, StyleSheet } from 'react-native';
import { C, R } from '../../theme';
import { Tap, Badge, ui, AppIcon, AttachmentImage } from '../common';
import {
  getServiceSectionKey,
  getServiceSectionStats,
  getProcedureStepDisplayPhotos,
} from '../../utils/procedureHelpers';

/**
 * Hiển thị danh sách dịch vụ của đơn; bấm vào một dịch vụ để xổ/thu các bước của dịch vụ đó.
 * Mặc định đóng hết, mở được nhiều dịch vụ cùng lúc.
 * Truyền `renderStep(step, service)` để tùy biến dòng bước (app thợ);
 * không truyền thì dùng `ProcedureStepRow` (chỉ xem — app khách).
 */
export function ProcedureServices({
  procedure,
  renderStep,
  resetKey,
  forceOpenKeys = null,
  showRequiredWarning = false,
  evidence = [],
  onPreviewPhoto,
}) {
  const services = Array.isArray(procedure?.services) ? procedure.services : [];
  const [openKeys, setOpenKeys] = useState(() => new Set());

  // Khi chuyển sang đơn khác -> đóng hết trở lại mặc định.
  useEffect(() => {
    setOpenKeys(new Set());
  }, [resetKey]);

  // Khi có danh sách dịch vụ cần mở cưỡng bức (vd: thiếu bước bắt buộc khi nộp biên bản).
  useEffect(() => {
    if (!Array.isArray(forceOpenKeys) || !forceOpenKeys.length) return;
    setOpenKeys((prev) => {
      const next = new Set(prev);
      forceOpenKeys.forEach((k) => next.add(String(k)));
      return next;
    });
  }, [forceOpenKeys]);

  if (!procedure || services.length === 0) return null;

  const toggleService = (svKey) => {
    setOpenKeys((prev) => {
      const next = new Set(prev);
      if (next.has(svKey)) next.delete(svKey);
      else next.add(svKey);
      return next;
    });
  };

  return (
    <View>
      {services.map((sv, svIdx) => {
        const svKey = getServiceSectionKey(sv, svIdx);
        const isOpen = openKeys.has(svKey);
        const stats = getServiceSectionStats(sv);
        const svSteps = Array.isArray(sv?.steps) ? sv.steps : [];

        return (
          <View key={svKey} style={styles.serviceRowWrap}>
            <Tap
              onPress={() => toggleService(svKey)}
              style={styles.serviceHeader}
            >
              <Text style={styles.chevron}>{isOpen ? '▾' : '▸'}</Text>
              <Text style={styles.serviceName} numberOfLines={2}>
                {sv.service_name || 'Dịch vụ kỹ thuật'}
              </Text>
              <Badge
                text={`${stats.done}/${stats.total} bước`}
                fg={stats.allDone ? C.greenInk : C.primary}
                bg={stats.allDone ? C.greenSoft : C.primarySoft}
              />
              {showRequiredWarning ? (
                stats.allDone ? (
                  <Text style={[styles.statusMark, { color: C.green }]}>✓</Text>
                ) : stats.hasRequiredPending ? (
                  <Text style={[styles.statusMark, { color: C.gold }]}>⚠</Text>
                ) : null
              ) : null}
            </Tap>

            {isOpen ? (
              <View style={styles.stepsWrap}>
                {svSteps.map((rawSt, stIdx) => {
                  const st = {
                    ...rawSt,
                    service_name: sv?.service_name || '',
                    service_id: rawSt?.service_id ?? sv?.service_id ?? null,
                    category_id:
                      rawSt?.category_id ??
                      rawSt?.service_category_id ??
                      sv?.category_id ??
                      sv?.service_category_id ??
                      null,
                  };
                  if (typeof renderStep === 'function') {
                    return renderStep(st, sv, { index: stIdx, serviceKey: svKey });
                  }
                  return (
                    <ProcedureStepRow
                      key={st.step_id || `${svKey}_st_${stIdx}`}
                      step={st}
                      first={stIdx === 0}
                      evidence={evidence}
                      onPreviewPhoto={onPreviewPhoto}
                    />
                  );
                })}
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

/**
 * Dòng hiển thị một bước trong quy trình (chỉ xem, dùng mặc định cho khách hàng).
 */
export function ProcedureStepRow({ step, first = false, evidence = [], onPreviewPhoto }) {
  if (!step) return null;
  const isDone = Boolean(step.status && step.status !== 'PENDING');
  const stepPhotos = getProcedureStepDisplayPhotos(step, evidence);
  const checkedList = Array.isArray(step.checked_items) && step.checked_items.length
    ? step.checked_items
    : (isDone && step.status !== 'SKIPPED' && Array.isArray(step.items) ? step.items : []);

  return (
    <View
      style={[
        styles.stepRow,
        !first && styles.stepRowBorder,
      ]}
    >
      <View style={styles.stepHeader}>
        <AppIcon
          name={isDone ? 'check-circle-2' : 'clock'}
          size={16}
          color={isDone ? C.green : C.muted}
          strokeWidth={2.2}
        />
        <Text style={styles.stepTitle}>
          Bước {step.step_no}: {step.title}
        </Text>
        <Text style={[styles.stepStatus, { color: isDone ? C.greenInk : C.muted }]}>
          {step.status === 'SKIPPED' ? 'Bỏ qua' : (isDone ? 'Hoàn thành' : 'Chờ thực hiện')}
        </Text>
      </View>

      {checkedList.length > 0 ? (
        <View style={styles.checkedWrap}>
          {checkedList.map((chk, ci) => (
            <Text key={`chk_${step.step_id || 's'}_${ci}`} style={[ui.meta, { color: C.ink2 }]}>
              ✓ {chk}
            </Text>
          ))}
        </View>
      ) : null}

      {step.note ? (
        <Text style={[ui.meta, styles.noteText]}>Ghi chú: {step.note}</Text>
      ) : null}

      {stepPhotos.length > 0 ? (
        <View style={styles.photosWrap}>
          {stepPhotos.map((ph, pi) => (
            <Tap
              key={ph.id || `stph_${step.step_id || 's'}_${pi}`}
              disabled={!onPreviewPhoto}
              style={styles.photoThumb}
              onPress={() =>
                onPreviewPhoto?.({
                  uri: ph.uri,
                  attachmentId: ph.dbAttachmentId ?? ph.attachment_id ?? null,
                  title: `Ảnh bước ${step.step_no}: ${step.title}`,
                })
              }
              scaleTo={0.97}
            >
              <AttachmentImage
                uri={ph.uri}
                attachmentId={ph.dbAttachmentId ?? ph.attachment_id ?? null}
                style={styles.photoImg}
                compact
              />
            </Tap>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  serviceRowWrap: {
    borderTopWidth: 1,
    borderTopColor: C.line,
  },
  serviceHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 11,
  },
  chevron: {
    fontSize: 13,
    fontWeight: '800',
    color: C.primary,
    width: 14,
  },
  serviceName: {
    flex: 1,
    fontWeight: '800',
    fontSize: 13.5,
    color: C.ink,
  },
  statusMark: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  stepsWrap: {
    paddingLeft: 10,
    paddingBottom: 6,
  },
  stepRow: {
    paddingTop: 6,
    paddingBottom: 4,
  },
  stepRowBorder: {
    paddingTop: 10,
    marginTop: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: C.line,
  },
  stepHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  stepTitle: {
    flex: 1,
    fontWeight: '700',
    fontSize: 13.5,
    color: C.ink,
  },
  stepStatus: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  checkedWrap: {
    paddingLeft: 24,
    marginTop: 4,
    gap: 2,
  },
  noteText: {
    paddingLeft: 24,
    marginTop: 4,
    color: C.ink2,
  },
  photosWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingLeft: 24,
    marginTop: 6,
  },
  photoThumb: {
    width: 58,
    height: 58,
    borderRadius: R.sm,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: C.line,
    backgroundColor: C.surface,
  },
  photoImg: {
    width: '100%',
    height: '100%',
  },
});
