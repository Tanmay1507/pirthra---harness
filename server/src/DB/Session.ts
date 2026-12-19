import mongoose, { Schema, Types } from 'mongoose';
import {
  ProviderId,
  WorkingMemory,
  Checkpoint,
  SessionMetrics,
} from '../../shared/types';

export interface ISession {
  userId: Types.ObjectId;
  title: string;
  activeProvider: ProviderId;
  activeModel: string;
  workingMemory: WorkingMemory;
  latestCheckpoint: Checkpoint;
  metrics: SessionMetrics;
  createdAt: Date;
  updatedAt: Date;
}

const ActiveEntitySchema = new Schema(
  {
    name: { type: String, required: true },
    summary: { type: String, required: true },
  },
  { _id: false } // Prevents MongoDB from generating unnecessary _id fields on sub-items
);

const SessionSchema = new Schema<ISession>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: {
      type: String,
      default: 'New Pithra Session',
      trim: true,
    },
    activeProvider: {
      type: String,
      enum: ['gemini', 'openrouter'],
      default: 'gemini',
      required: true,
    },
    activeModel: {
      type: String,
      default: 'gemini-3.5-flash-lite',
      required: true,
    },
    workingMemory: {
      goal: { type: String, default: '' },
      decisions: { type: [String], default: [] },
      constraints: { type: [String], default: [] },
      activeEntities: { type: [ActiveEntitySchema], default: [] },
    },
    latestCheckpoint: {
      summary: { type: String, default: '' },
      compactedUpToTurnIndex: { type: Number, default: 0 },
      updatedAt: { type: Date, default: Date.now },
    },
    metrics: {
      rawConversationTokens: { type: Number, default: 0 },
      actualSentTokens: { type: Number, default: 0 },
      cachedInputTokens: { type: Number, default: 0 },
      estimatedUsdSaved: { type: Number, default: 0 },
    },
  },
  { timestamps: true }
);

export const Session = mongoose.model<ISession>('Session', SessionSchema);