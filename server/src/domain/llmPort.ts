import { LLMPort , ProviderId} from '../../shared/types';
import {GeminiAdapter}from '../adapters/geminiAdapter';
import {OpenRouterAdapter} from '../adapters/openrouterAdapter';

export type {LLMPort};

const adapterRegistry : Record<ProviderId , LLMPort> = {
    gemini:new GeminiAdapter(),
    openrouter: new OpenRouterAdapter(),

};


export function getAdapter (providerId:ProviderId):LLMPort{
    const adapter = adapterRegistry[providerId];
    
    if (!adapter){
        throw new Error (`Unsupported LLM provider:"${providerId}"`);

    }
    return adapter;
}