<script lang="ts">
  interface Props {
    /** Side of the square, in pixels. */
    size: number;
  }

  let { size }: Props = $props();
</script>

<img src="/src/assets/logo.png" alt="" width={size} height={size} class="rounded-[28%]" />
