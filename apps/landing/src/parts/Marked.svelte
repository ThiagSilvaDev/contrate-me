<script lang="ts">
  import { markTerms } from '../content/marks.js';

  interface Props {
    text: string;
    /** Words to go over with the marker. */
    terms: string[];
  }

  let { text, terms }: Props = $props();
</script>

{#each markTerms(text, terms) as part, index (index)}{#if part.marked}<mark class="marker"
      >{part.text}</mark
    >{:else}{part.text}{/if}{/each}
